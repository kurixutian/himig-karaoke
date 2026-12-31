import {
  REACTION_MIN_INTERVAL_MS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  sanitizeSingerName,
  type HistoryEntry,
  type QueueItem,
  type ReactionEvent,
  type ReactionKind,
} from '@himig-karaoke/shared';

export {
  BrowserHostPeer,
  BrowserRemotePeer,
} from './p2pPeers';

export const REACTION_COOLDOWN_MS = REACTION_MIN_INTERVAL_MS;

export interface StandaloneTrack {
  id: string;
  source: 'local' | 'youtube';
  title: string;
  subtitle: string;
  singerName: string;
  ownerClientId: string;
  videoId?: string;
  thumbnailUrl?: string;
  objectUrl?: string;
  localCacheKey?: string;
  isVideo: boolean;
  durationSec: number | null;
  addedAt: number;
  reservedByUid?: string;
  reservedByName?: string;
  reservedByAvatar?: string;
}

export interface RoomGuest {
  uid: string;
  name: string;
  avatarId?: string;
  joinedAt: number;
}

export interface StandaloneState {
  roomCode: string;
  current: StandaloneTrack | null;
  queue: StandaloneTrack[];
  isPlaying: boolean;
  tempo: number;
  partyMode: boolean;
  positionSec?: number;
  progressUpdatedAt?: number;
  durationSec?: number;
  seekSeq?: number;
  seekTargetSec?: number;
  history: HistoryEntry[];
  connectedPeers: number;
  playedKeys?: string[];
  playedHistory?: string[];
  allowMultipleReserves?: boolean;
  autoPlayNext?: boolean;
  maxSongsPerGuest?: number | null;
  maxGuests?: number | null;
  roomLocked?: boolean;
  guests?: RoomGuest[];
}

export function interpolateStandaloneProgress(state: StandaloneState, now = Date.now()): number {
  const elapsed = state.isPlaying && state.progressUpdatedAt ? Math.max(0, now - state.progressUpdatedAt) / 1000 : 0;
  const value = (state.positionSec ?? 0) + elapsed;
  return state.durationSec && state.durationSec > 0 ? Math.min(state.durationSec, Math.max(0, value)) : Math.max(0, value);
}

export type P2PCommand = 'play' | 'pause' | 'toggle' | 'skip' | 'restart' | 'ended' | 'tempo' | 'seek';

export type P2PMessage =
  | { type: 'state'; state: StandaloneState }
  | { type: 'progress'; positionSec: number; durationSec: number; isPlaying: boolean }
  | { type: 'reaction'; reaction: ReactionEvent }
  | { type: 'notice'; message: string }
  | {
      type: 'add_yt';
      videoId: string;
      title: string;
      subtitle: string;
      singerName: string;
      avatarId?: string;
      thumbnailUrl?: string;
      playNext?: boolean;
      durationSec?: number | null;
    }
  | { type: 'remove'; id: string }
  | { type: 'move'; id: string; dir: -1 | 1 }
  | { type: 'move_top'; id: string }
  | { type: 'clear_queue' }
  | { type: 'shuffle_queue' }
  | { type: 'cmd'; command: P2PCommand; tempo?: number; positionSec?: number }
  | { type: 'send_reaction'; kind: ReactionKind; singerName: string };

export function generateRoomCode(): string {
  const bytes = new Uint8Array(ROOM_CODE_LENGTH);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (let i = 0; i < bytes.length; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

export function randomId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

export function buildStaticQrUrl(basePrefix: string, roomCode: string): string {
  const cleanBase = basePrefix.replace(/\/+$/, '');
  return `${window.location.origin}${cleanBase}/remote?code=${encodeURIComponent(roomCode)}`;
}

export function createInitialStandaloneState(roomCode: string): StandaloneState {
  return {
    roomCode,
    current: null,
    queue: [],
    isPlaying: false,
    tempo: 1,
    partyMode: false,
    positionSec: 0,
    durationSec: 0,
    seekSeq: 0,
    seekTargetSec: 0,
    history: [],
    connectedPeers: 0,
    autoPlayNext: true,
  };
}

export function sanitizeStateForBroadcast(state: StandaloneState): StandaloneState {
  const stripTrack = (t: StandaloneTrack): StandaloneTrack => {
    const { objectUrl: _unused, ...clean } = t;
    void _unused;
    return clean;
  };
  return {
    ...state,
    current: state.current ? stripTrack(state.current) : null,
    queue: state.queue.map(stripTrack),
  };
}

export function canPeerMutateTrack(
  track: Pick<StandaloneTrack, 'ownerClientId'>,
  peerId: string,
  partyMode: boolean,
): boolean {
  return peerId === 'host' || partyMode || track.ownerClientId === peerId;
}

export function canPeerControlCurrent(
  current: Pick<StandaloneTrack, 'ownerClientId'> | null,
  peerId: string,
  partyMode: boolean,
): boolean {
  if (peerId === 'host' || partyMode) return true;
  return current !== null && current.ownerClientId === peerId;
}

export function canPeerTogglePartyMode(peerId: string): boolean {
  return peerId === 'host';
}

export function toQueueItem(track: StandaloneTrack): QueueItem {
  return {
    itemId: track.id,
    trackId: track.videoId ? `yt_${track.videoId}` : track.id,
    source: track.source,
    title: track.title,
    subtitle: track.subtitle,
    singerName: track.singerName,
    ownerClientId: track.ownerClientId || 'host',
    reservedByUid: track.reservedByUid ?? track.ownerClientId ?? 'host',
    reservedByName: track.reservedByName ?? track.singerName,
    reservedByAvatar: track.reservedByAvatar,
    durationSec: track.durationSec,
    isVideo: track.isVideo,
    thumbnailUrl:
      track.thumbnailUrl ??
      (track.videoId ? `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg` : undefined),
    addedAt: track.addedAt,
    resolveStatus: 'ready',
  };
}

export function makeReaction(kind: ReactionKind, singerName: string): ReactionEvent {
  return {
    id: randomId('r'),
    kind,
    singerName: sanitizeSingerName(singerName, 'Guest'),
    sentAt: Date.now(),
  };
}
