import { randomBytes } from 'node:crypto';
import {
  MAX_QUEUE_SIZE,
  REACTION_MIN_INTERVAL_MS,
  SKIP_NOTICE_DURATION_MS,
  clampPitch,
  clampTempo,
  clampVolume,
  interleaveFairRotation,
  pickScoreTagline,
  sanitizeSingerName,
  type ActivePlayerInfo,
  type Capabilities,
  type HistoryEntry,
  type HistoryResponse,
  type NoticeEvent,
  type PlaybackState,
  type PlayerKind,
  type QueueAddRequest,
  type QueueItem,
  type ReactionEvent,
  type ReactionKind,
  type RoomSettings,
  type RoomState,
  type ScoreCard,
  type VocalChannelMode,
} from '@himig-karaoke/shared';

export interface RoomStateCallbacks {
  onStateChange: (state: RoomState) => void;
  onTick: (playback: PlaybackState) => void;
  onNotice: (notice: NoticeEvent) => void;
  onReaction: (reaction: ReactionEvent) => void;
  onScoreCard?: (score: ScoreCard) => void;
  onPreResolve?: (item: QueueItem) => void;
  getConnectedClients: () => number;
  getCapabilities: () => Capabilities;
  getHostUrl: () => string;
  getRemoteQrUrl: () => string;
}

const DEFAULT_PLAYER_STALE_MS = 25_000;

export class RoomStateManager {
  private readonly roomCode: string;
  private readonly cb: RoomStateCallbacks;
  private readonly queue: QueueItem[] = [];
  private readonly history: HistoryEntry[] = [];
  private readonly lastReactionAt = new Map<string, number>();
  private readonly settings: RoomSettings;
  private activePlayer: ActivePlayerInfo | null = null;
  private revision = 1;
  private playback: PlaybackState;

  constructor(options: {
    roomCode: string;
    initialSettings: RoomSettings;
    callbacks: RoomStateCallbacks;
  }) {
    this.roomCode = options.roomCode;
    this.settings = { ...options.initialSettings };
    this.cb = options.callbacks;
    this.playback = {
      currentItem: null,
      isPlaying: false,
      positionSec: 0,
      durationSec: 0,
      volume: 1,
      pitch: 0,
      tempo: 1,
      vocalChannel: 'both',
      mediaUrl: null,
      streamNonce: 1,
      updatedAt: Date.now(),
    };
  }

  getSnapshot(): RoomState {
    return {
      roomCode: this.roomCode,
      hostUrl: this.cb.getHostUrl(),
      remoteQrUrl: this.cb.getRemoteQrUrl(),
      activePlayer: this.activePlayer ? { ...this.activePlayer } : null,
      playback: {
        ...this.playback,
        currentItem: this.playback.currentItem ? { ...this.playback.currentItem } : null,
      },
      queue: this.queue.map((i) => ({ ...i })),
      settings: { ...this.settings },
      capabilities: this.cb.getCapabilities(),
      connectedClients: this.cb.getConnectedClients(),
      revision: this.revision,
    };
  }

  getSettings(): RoomSettings {
    return { ...this.settings };
  }

  updateSettings(patch: Partial<RoomSettings>): void {
    const prevFair = this.settings.fairRotation;
    Object.assign(this.settings, patch);
    if (!prevFair && this.settings.fairRotation && this.queue.length > 2) {
      const rotated = interleaveFairRotation(this.queue);
      this.queue.length = 0;
      this.queue.push(...rotated);
    }
    this.emitState();
  }

  addItem(input: QueueAddRequest, ownerClientId: string, fallbackSinger: string): QueueItem | 'queue_full' {
    if (this.queue.length >= MAX_QUEUE_SIZE) return 'queue_full';
    const item: QueueItem = {
      itemId: `q_${randomBytes(5).toString('hex')}`,
      trackId: input.trackId,
      source: input.source,
      title: input.title.trim().slice(0, 140) || 'Untitled',
      subtitle: (input.subtitle ?? (input.source === 'youtube' ? 'YouTube' : 'Local')).slice(0, 80),
      singerName: sanitizeSingerName(input.singerName, fallbackSinger),
      ownerClientId,
      durationSec: input.durationSec ?? null,
      isVideo: input.isVideo ?? true,
      thumbnailUrl: input.thumbnailUrl,
      addedAt: Date.now(),
      resolveStatus: input.source === 'local' ? 'ready' : 'idle',
      songbookNumber: input.songbookNumber,
    };

    if (input.playNext) {
      this.queue.unshift(item);
    } else {
      this.queue.push(item);
      if (this.settings.fairRotation && this.queue.length > 2) {
        const rotated = interleaveFairRotation(this.queue);
        this.queue.length = 0;
        this.queue.push(...rotated);
      }
    }

    if (!this.playback.currentItem) {
      this.advanceToNext(false, false);
    } else {
      this.triggerUpNextPreResolve();
      this.emitState();
    }
    return item;
  }

  removeItem(itemId: string): boolean {
    const idx = this.queue.findIndex((i) => i.itemId === itemId);
    if (idx === -1) return false;
    this.queue.splice(idx, 1);
    this.triggerUpNextPreResolve();
    this.emitState();
    return true;
  }

  findItem(itemId: string): QueueItem | null {
    return this.queue.find((i) => i.itemId === itemId) ?? null;
  }

  reorder(orderedIds: string[]): void {
    const byId = new Map(this.queue.map((i) => [i.itemId, i]));
    const next: QueueItem[] = [];
    for (const id of orderedIds) {
      const item = byId.get(id);
      if (item) {
        next.push(item);
        byId.delete(id);
      }
    }
    for (const remaining of byId.values()) next.push(remaining);
    this.queue.length = 0;
    this.queue.push(...next);
    this.triggerUpNextPreResolve();
    this.emitState();
  }

  patchItem(itemId: string, patch: { singerName?: string; vocalChannel?: VocalChannelMode }): QueueItem | null {
    const item = this.findItem(itemId);
    if (!item) return null;
    if (patch.singerName !== undefined) item.singerName = sanitizeSingerName(patch.singerName, item.singerName);
    if (patch.vocalChannel !== undefined) item.vocalChannel = patch.vocalChannel;
    this.emitState();
    return item;
  }

  setResolveStatus(trackId: string, status: QueueItem['resolveStatus'], cached?: boolean, error?: string): void {
    let changed = false;
    if (this.playback.currentItem?.trackId === trackId) {
      this.playback.currentItem.resolveStatus = status;
      if (cached !== undefined) this.playback.currentItem.cached = cached;
      this.playback.currentItem.resolveError = error;
      changed = true;
    }
    for (const item of this.queue) {
      if (item.trackId === trackId) {
        item.resolveStatus = status;
        if (cached !== undefined) item.cached = cached;
        item.resolveError = error;
        changed = true;
      }
    }
    if (changed) this.emitState();
  }

  claimPlayer(clientId: string, kind: PlayerKind, label: string, force = false): boolean {
    const now = Date.now();
    const isStale =
      this.activePlayer !== null && now - this.activePlayer.lastHeartbeatAt > DEFAULT_PLAYER_STALE_MS;

    if (this.activePlayer && this.activePlayer.clientId !== clientId && !force && !isStale) {
      return false;
    }

    this.activePlayer = {
      clientId,
      kind,
      label: sanitizeSingerName(label, kind === 'tv' ? 'TV Screen' : 'Phone Player'),
      claimedAt: now,
      lastHeartbeatAt: now,
    };

    if (this.playback.currentItem && !this.playback.isPlaying) {
      this.playback.isPlaying = true;
      this.playback.updatedAt = now;
    }
    this.emitState();
    return true;
  }

  heartbeat(clientId: string, posSec?: number, durSec?: number, isPlaying?: boolean): void {
    if (!this.activePlayer || this.activePlayer.clientId !== clientId) return;
    const now = Date.now();
    this.activePlayer.lastHeartbeatAt = now;
    if (typeof posSec === 'number' && Number.isFinite(posSec)) this.playback.positionSec = Math.max(0, posSec);
    if (typeof durSec === 'number' && Number.isFinite(durSec) && durSec >= 0) this.playback.durationSec = durSec;
    if (typeof isPlaying === 'boolean') this.playback.isPlaying = isPlaying;
    this.playback.updatedAt = now;
    this.cb.onTick({ ...this.playback });
  }

  releasePlayer(clientId: string): void {
    if (!this.activePlayer || this.activePlayer.clientId !== clientId) return;
    this.activePlayer = null;
    this.playback.isPlaying = false;
    this.playback.updatedAt = Date.now();
    this.emitState();
  }

  setPlaying(playing: boolean): void {
    if (!this.playback.currentItem) return;
    this.playback.isPlaying = playing && this.activePlayer !== null;
    this.playback.updatedAt = Date.now();
    this.emitState();
  }

  seek(posSec: number): void {
    this.playback.positionSec = Math.max(0, Number.isFinite(posSec) ? posSec : 0);
    this.playback.streamNonce += 1;
    this.playback.updatedAt = Date.now();
    this.emitState();
  }

  setVolume(vol: number): void {
    this.playback.volume = clampVolume(vol);
    this.playback.updatedAt = Date.now();
    this.emitState();
  }

  setPitch(semitones: number): void {
    const next = clampPitch(semitones);
    if (next === this.playback.pitch) return;
    this.playback.pitch = next;
    this.playback.streamNonce += 1;
    this.refreshMediaUrl();
    this.playback.updatedAt = Date.now();
    this.emitState();
  }

  setTempo(tempo: number): void {
    this.playback.tempo = clampTempo(tempo);
    this.playback.updatedAt = Date.now();
    this.emitState();
  }

  setVocalChannel(mode: VocalChannelMode): void {
    if (this.playback.vocalChannel === mode) return;
    this.playback.vocalChannel = mode;
    this.playback.streamNonce += 1;
    this.refreshMediaUrl();
    this.playback.updatedAt = Date.now();
    this.emitState();
  }

  skip(): void {
    this.advanceToNext(true, false);
  }

  ended(itemId?: string): void {
    if (itemId && this.playback.currentItem?.itemId !== itemId) return;
    this.advanceToNext(false, false);
  }

  reportFailure(itemId?: string, reason?: string): void {
    const failed = this.playback.currentItem;
    if (!failed) return;
    if (itemId && failed.itemId !== itemId) return;

    const notice: NoticeEvent = {
      id: `n_${randomBytes(4).toString('hex')}`,
      level: 'warning',
      message: 'Video unavailable on this player — skipping to next',
      durationMs: SKIP_NOTICE_DURATION_MS,
      action: 'retry_or_search',
      failedItem: {
        itemId: failed.itemId,
        trackId: failed.trackId,
        source: failed.source,
        title: failed.title,
        singerName: failed.singerName,
        searchQuery: `${failed.title} karaoke`,
      },
      createdAt: Date.now(),
    };
    console.warn(`[HimigKaraoke] Track failed (${failed.trackId}): ${reason ?? 'playback error'}`);
    this.cb.onNotice(notice);
    this.advanceToNext(false, true);
  }

  sendReaction(kind: ReactionKind, singerName: string, clientId?: string): ReactionEvent | 'rate_limited' {
    const now = Date.now();
    if (clientId) {
      const prev = this.lastReactionAt.get(clientId) ?? 0;
      if (now - prev < REACTION_MIN_INTERVAL_MS) return 'rate_limited';
      this.lastReactionAt.set(clientId, now);
    }
    const evt: ReactionEvent = {
      id: `r_${randomBytes(4).toString('hex')}`,
      kind,
      singerName: sanitizeSingerName(singerName, 'Guest'),
      sentAt: now,
    };
    this.cb.onReaction(evt);
    return evt;
  }

  getHistory(): HistoryResponse {
    const songCounts = new Map<string, { trackId: string; title: string; count: number }>();
    const singerCounts = new Map<string, number>();
    for (const h of this.history) {
      if (h.failed) continue;
      const cur = songCounts.get(h.trackId);
      if (cur) cur.count += 1;
      else songCounts.set(h.trackId, { trackId: h.trackId, title: h.title, count: 1 });
      singerCounts.set(h.singerName, (singerCounts.get(h.singerName) ?? 0) + 1);
    }
    return {
      entries: this.history.slice(0, 100),
      topSongs: Array.from(songCounts.values()).sort((a, b) => b.count - a.count).slice(0, 10),
      topSingers: Array.from(singerCounts.entries())
        .map(([singerName, count]) => ({ singerName, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10),
    };
  }

  private advanceToNext(skipped: boolean, failed: boolean): void {
    if (this.playback.currentItem) {
      const completed = this.playback.currentItem;
      const shouldScore = !skipped && !failed;
      const score = shouldScore ? 78 + (randomBytes(1)[0] % 23) : undefined; // fun 78..100 score
      this.history.unshift({
        itemId: completed.itemId,
        trackId: completed.trackId,
        source: completed.source,
        title: completed.title,
        singerName: completed.singerName,
        completedAt: Date.now(),
        skipped,
        failed,
        score,
      });
      if (this.history.length > 500) this.history.length = 500;
      if (score !== undefined) {
        this.cb.onScoreCard?.({
          itemId: completed.itemId,
          singerName: completed.singerName,
          title: completed.title,
          score,
          tagline: pickScoreTagline(score),
          shownAt: Date.now(),
        });
      }
    }

    const next = this.queue.shift() ?? null;
    this.playback.currentItem = next;
    this.playback.positionSec = 0;
    this.playback.durationSec = next?.durationSec ?? 0;
    this.playback.pitch = 0;
    this.playback.tempo = 1;
    this.playback.vocalChannel = next?.vocalChannel ?? 'both';
    this.playback.isPlaying = next !== null && this.activePlayer !== null;
    this.playback.streamNonce += 1;
    this.refreshMediaUrl();
    this.playback.updatedAt = Date.now();
    this.triggerUpNextPreResolve();
    this.emitState();
  }

  private refreshMediaUrl(): void {
    const item = this.playback.currentItem;
    if (!item) {
      this.playback.mediaUrl = null;
      return;
    }
    const base = `/api/media/${encodeURIComponent(item.trackId)}`;
    const params = new URLSearchParams();
    if (this.playback.pitch !== 0) params.set('pitch', String(this.playback.pitch));
    if (this.playback.vocalChannel !== 'both') params.set('vocal', this.playback.vocalChannel);
    params.set('v', String(this.playback.streamNonce));
    this.playback.mediaUrl = `${base}?${params.toString()}`;
  }

  private triggerUpNextPreResolve(): void {
    const next = this.queue[0];
    if (next && next.source === 'youtube' && next.resolveStatus === 'idle') {
      this.cb.onPreResolve?.(next);
    }
  }

  private emitState(): void {
    this.revision += 1;
    this.cb.onStateChange(this.getSnapshot());
  }
}
