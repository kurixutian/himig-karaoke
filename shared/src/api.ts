import type { ErrorCode, ReactionKind } from './constants.js';
import type {
  ActivePlayerInfo,
  ClientSummary,
  HistoryEntry,
  LocalTrack,
  NoticeEvent,
  PlaybackState,
  PlaybackTick,
  PlayerKind,
  QueueItem,
  ReactionEvent,
  RoomState,
  ScoreCard,
  TrackSource,
  VocalChannelMode,
  YouTubeResult,
} from './types.js';

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
  };
}

export interface PairRequest {
  code?: string;
  token?: string;
  singerName?: string;
  deviceLabel?: string;
}

export interface PairResponse {
  sessionToken: string;
  clientId: string;
  singerName: string;
  isAdmin: boolean;
  isLocalhost: boolean;
  roomState: RoomState;
}

export interface AdminUnlockRequest {
  pin: string;
}

export interface AdminUnlockResponse {
  isAdmin: boolean;
}

export interface UpdateSettingsRequest {
  partyMode?: boolean;
  adminPin?: string | null;
  fairRotation?: boolean;
  cachePolicy?: 'off' | 'on_demand' | 'auto';
  maxSongsPerGuest?: number;
  showSplashClock?: boolean;
  hideSplashUrl?: boolean;
  selectedIp?: string;
}

export interface KickClientRequest {
  clientId: string;
  banIp?: boolean;
}

export interface ClientsResponse {
  clients: ClientSummary[];
}

export interface LibraryResponse {
  tracks: LocalTrack[];
  total: number;
  scanning: boolean;
}

export interface YouTubeSearchResponse {
  results: YouTubeResult[];
  query: string;
  karaokeSuffixApplied: boolean;
}

export interface QueueAddRequest {
  source: TrackSource;
  trackId: string;
  title: string;
  subtitle?: string;
  singerName?: string;
  durationSec?: number | null;
  isVideo?: boolean;
  thumbnailUrl?: string;
  playNext?: boolean;
  songbookNumber?: string;
}

export interface QueueAddResponse {
  item: QueueItem;
  roomState: RoomState;
}

export interface QueueReorderRequest {
  orderedItemIds: string[];
}

export interface QueuePatchRequest {
  singerName?: string;
  vocalChannel?: VocalChannelMode;
}

export type PlayerCommandType =
  | 'play'
  | 'pause'
  | 'toggle'
  | 'seek'
  | 'restart'
  | 'skip'
  | 'volume'
  | 'pitch'
  | 'tempo'
  | 'vocal_channel'
  | 'report_error'
  | 'ended';

export interface PlayerCommandRequest {
  command: PlayerCommandType;
  value?: number | string;
  itemId?: string;
  reason?: string;
  clientId?: string;
}

export interface PlayerClaimRequest {
  kind: PlayerKind;
  label?: string;
  force?: boolean;
}

export interface PlayerClaimResponse {
  claimed: boolean;
  activePlayer: ActivePlayerInfo | null;
  playback: PlaybackState;
}

export interface PlayerHeartbeatRequest {
  positionSec?: number;
  durationSec?: number;
  isPlaying?: boolean;
}

export interface ReactionRequest {
  kind: ReactionKind;
  singerName?: string;
}

export interface HistoryResponse {
  entries: HistoryEntry[];
  topSongs: Array<{ trackId: string; title: string; count: number }>;
  topSingers: Array<{ singerName: string; count: number }>;
}

export type SseEventMessage =
  | { type: 'room_state'; data: RoomState }
  | { type: 'playback_tick'; data: PlaybackTick }
  | { type: 'reaction'; data: ReactionEvent }
  | { type: 'score_card'; data: ScoreCard }
  | { type: 'notice'; data: NoticeEvent };
