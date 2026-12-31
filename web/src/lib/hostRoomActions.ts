import { REACTION_MIN_INTERVAL_MS } from '@himig-karaoke/shared';
import {
  canPeerControlCurrent,
  canPeerMutateTrack,
  makeReaction,
  randomId,
  type P2PMessage,
  type StandaloneState,
  type StandaloneTrack,
} from './webKaraoke';

export interface HostActionResult {
  nextState?: StandaloneState;
  broadcastReaction?: ReturnType<typeof makeReaction>;
  restartVideo?: boolean;
  revokedUrl?: string;
  deniedReason?: string;
  changed?: boolean;
}

export function advanceHostState(prev: StandaloneState, skipped: boolean): {
  nextState: StandaloneState;
  revokedUrl?: string;
} {
  const history = prev.current
    ? [
        {
          itemId: prev.current.id,
          trackId: prev.current.videoId ? `yt_${prev.current.videoId}` : prev.current.id,
          source: prev.current.source,
          title: prev.current.title,
          singerName: prev.current.singerName,
          completedAt: Date.now(),
          skipped,
          failed: false,
        },
        ...prev.history,
      ].slice(0, 100)
    : prev.history;

  const [next, ...rest] = prev.queue;
  const shouldAutoPlay = prev.autoPlayNext !== false;
  return {
    nextState: {
      ...prev,
      current: next ?? null,
      queue: rest,
      isPlaying: Boolean(next) && shouldAutoPlay,
      positionSec: 0,
      durationSec: next?.durationSec ?? 0,
      seekTargetSec: 0,
      seekSeq: (prev.seekSeq ?? 0) + 1,
      history,
    },
    revokedUrl: prev.current?.objectUrl,
  };
}

export function addTrackToHostState(
  prev: StandaloneState,
  track: StandaloneTrack,
  playNext = false,
): StandaloneState {
  const queue = playNext ? [track, ...prev.queue] : [...prev.queue, track];
  if (!prev.current) {
    const [first, ...rest] = queue;
    const shouldAutoPlay = prev.autoPlayNext !== false;
    return { ...prev, current: first ?? null, queue: rest, isPlaying: Boolean(first) && shouldAutoPlay };
  }
  return { ...prev, queue };
}

export function checkReserveAllowed(
  prev: StandaloneState,
  videoId: string,
  title: string,
  peerId: string,
): string | null {
  const normalized = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  const active = [prev.current, ...prev.queue].filter((t): t is StandaloneTrack => Boolean(t));
  const matches = active.filter(
    (t) =>
      (Boolean(videoId) && t.videoId?.toLowerCase().trim() === videoId.toLowerCase().trim()) ||
      normalized(t.title) === normalized(title),
  ).length;
  if (matches && !prev.allowMultipleReserves) return 'That song is already reserved.';
  if (matches >= 2) return 'A song can only be reserved twice.';
  const perGuest = prev.maxSongsPerGuest;
  if (peerId !== 'host' && perGuest) {
    const ownActive = active.filter((t) => (t.reservedByUid ?? t.ownerClientId) === peerId).length;
    if (ownActive >= perGuest) return 'Your room reserve limit has been reached.';
  }
  return null;
}

export function applyHostIncomingMessage(
  prev: StandaloneState,
  msg: P2PMessage,
  peerId: string,
  lastReactionByPeer: Map<string, number>,
  now = Date.now(),
): HostActionResult {
  switch (msg.type) {
    case 'add_yt': {
      const denied = checkReserveAllowed(prev, msg.videoId, msg.title, peerId);
      if (denied) return { deniedReason: denied };
      const track: StandaloneTrack = {
        id: randomId('q'),
        source: 'youtube',
        title: msg.title,
        subtitle: msg.subtitle,
        singerName: msg.singerName,
        ownerClientId: peerId,
        reservedByUid: peerId,
        reservedByName: msg.singerName,
        reservedByAvatar: msg.avatarId,
        videoId: msg.videoId,
        thumbnailUrl: msg.thumbnailUrl ?? `https://i.ytimg.com/vi/${msg.videoId}/hqdefault.jpg`,
        isVideo: true,
        durationSec:
          typeof msg.durationSec === 'number' && Number.isFinite(msg.durationSec) && msg.durationSec > 0
            ? msg.durationSec
            : null,
        addedAt: now,
      };
      return { nextState: addTrackToHostState(prev, track, Boolean(msg.playNext)), changed: true };
    }
    case 'remove': {
      const target = prev.queue.find((i) => i.id === msg.id);
      if (!target) return { changed: false };
      if (peerId !== 'host' && target.reservedByUid !== peerId) {
        return { deniedReason: 'You can only remove songs you reserved.' };
      }
      return {
        nextState: { ...prev, queue: prev.queue.filter((i) => i.id !== msg.id) },
        revokedUrl: target.objectUrl,
        changed: true,
      };
    }
    case 'move': {
      const idx = prev.queue.findIndex((i) => i.id === msg.id);
      const swap = idx + msg.dir;
      if (idx < 0 || swap < 0 || swap >= prev.queue.length) return { changed: false };
      if (!canPeerMutateTrack(prev.queue[idx], peerId, prev.partyMode)) {
        return { deniedReason: 'You can only reorder your own songs (unless Party Mode is on).' };
      }
      const list = [...prev.queue];
      [list[idx], list[swap]] = [list[swap], list[idx]];
      return { nextState: { ...prev, queue: list }, changed: true };
    }
    case 'move_top': {
      const idx = prev.queue.findIndex((i) => i.id === msg.id);
      if (idx < 0) return { changed: false };
      if (peerId !== 'host' && !prev.partyMode) {
        return { deniedReason: 'Only the host can prioritize songs (unless Party Mode is on).' };
      }
      if (idx === 0) return { changed: false };
      const list = [...prev.queue];
      const [item] = list.splice(idx, 1);
      list.unshift(item);
      return { nextState: { ...prev, queue: list }, changed: true };
    }
    case 'clear_queue': {
      if (peerId !== 'host') {
        return { deniedReason: 'Only the host can clear the queue.' };
      }
      if (prev.queue.length === 0) return { changed: false };
      return { nextState: { ...prev, queue: [] }, changed: true };
    }
    case 'shuffle_queue': {
      if (peerId !== 'host' && !prev.partyMode) {
        return { deniedReason: 'Only the host can shuffle the queue (unless Party Mode is on).' };
      }
      if (prev.queue.length <= 1) return { changed: false };
      const list = [...prev.queue];
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      return { nextState: { ...prev, queue: list }, changed: true };
    }
    case 'cmd': {
      if (msg.command === 'ended') {
        if (peerId !== 'host') return { deniedReason: 'Only the host can finish the active track.' };
        return { ...advanceHostState(prev, false), changed: true };
      }
      if (!canPeerControlCurrent(prev.current, peerId, prev.partyMode)) {
        return { deniedReason: 'Only the host or current singer can control playback.' };
      }
      if (msg.command === 'skip') return { ...advanceHostState(prev, true), changed: true };
      if (msg.command === 'restart') {
        return {
          nextState: { ...prev, positionSec: 0, seekTargetSec: 0, seekSeq: (prev.seekSeq ?? 0) + 1 },
          restartVideo: true,
          changed: true,
        };
      }
      if (msg.command === 'seek' && typeof msg.positionSec === 'number' && Number.isFinite(msg.positionSec)) {
        const target = Math.max(0, msg.positionSec);
        return {
          nextState: { ...prev, positionSec: target, seekTargetSec: target, seekSeq: (prev.seekSeq ?? 0) + 1 },
          changed: true,
        };
      }
      if (msg.command === 'play') {
        if (!prev.current) return { changed: false };
        return { nextState: { ...prev, isPlaying: true }, changed: true };
      }
      if (msg.command === 'pause') {
        return { nextState: { ...prev, isPlaying: false }, changed: true };
      }
      if (msg.command === 'toggle') {
        if (!prev.current) return { changed: false };
        return { nextState: { ...prev, isPlaying: !prev.isPlaying }, changed: true };
      }
      if (msg.command === 'tempo' && typeof msg.tempo === 'number' && Number.isFinite(msg.tempo)) {
        return { nextState: { ...prev, tempo: msg.tempo }, changed: true };
      }
      return { changed: false };
    }
    case 'send_reaction': {
      const last = lastReactionByPeer.get(peerId);
      if (last !== undefined && now - last < REACTION_MIN_INTERVAL_MS) return { changed: false };
      lastReactionByPeer.set(peerId, now);
      return { broadcastReaction: makeReaction(msg.kind, msg.singerName), changed: false };
    }
    default:
      return { changed: false };
  }
}
