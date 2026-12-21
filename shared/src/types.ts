import type { ReactionKind } from './constants.js';

export type TrackSource = 'local' | 'youtube';
export type PlayerKind = 'tv' | 'player';
export type VocalChannelMode = 'both' | 'left' | 'right';
export type NoticeLevel = 'info' | 'warning' | 'error';
export type ResolveStatus = 'idle' | 'resolving' | 'ready' | 'failed';
export type CachePolicy = 'off' | 'on_demand' | 'auto';

export interface NetworkInterfaceInfo {
  name: string;
  address: string;
  priority: number;
  kind: 'eth' | 'wlan' | 'ap' | 'other';
}

export interface Capabilities {
  youtube: boolean;
  ffmpeg: boolean;
  pitchShift: boolean;
  cache: boolean;
  localLibrary: boolean;
  localTrackCount: number;
  /** Phase 2 / Mode B extension flags */
  vocalToggle: boolean;
  androidHost: boolean;
  mdns: boolean;
}

export interface ServerInfo {
  appName: string;
  protocolVersion: number;
  hostUrl: string;
  selectedIp: string;
  port: number;
  interfaces: NetworkInterfaceInfo[];
  capabilities: Capabilities;
  adminPinEnabled: boolean;
  partyMode: boolean;
  /** Optional Phase 2 extension hook */
  fairRotation?: boolean;
}

export interface LocalTrack {
  id: string;
  source: 'local';
  title: string;
  artist: string;
  folder: string;
  ext: string;
  sizeBytes: number;
  durationSec: number | null;
  isVideo: boolean;
  /** Optional Phase 2 extension hook: persistent 5-digit songbook ID */
  songbookNumber?: string;
  /** Optional Phase 2 extension hook: dual-channel KTV flag */
  hasMultiplexVocals?: boolean;
}

export interface YouTubeResult {
  id: string;
  videoId: string;
  source: 'youtube';
  title: string;
  channel: string;
  durationSec: number | null;
  thumbnailUrl: string;
}

export interface QueueItem {
  itemId: string;
  trackId: string;
  source: TrackSource;
  title: string;
  subtitle: string;
  singerName: string;
  ownerClientId: string;
  durationSec: number | null;
  isVideo: boolean;
  thumbnailUrl?: string;
  addedAt: number;
  resolveStatus: ResolveStatus;
  resolveError?: string;
  cached?: boolean;
  /** Optional Phase 2 extension hooks */
  songbookNumber?: string;
  vocalChannel?: VocalChannelMode;
}

export interface PlaybackState {
  currentItem: QueueItem | null;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  volume: number;
  pitch: number;
  tempo: number;
  vocalChannel: VocalChannelMode;
  mediaUrl: string | null;
  streamNonce: number;
  updatedAt: number;
}

export interface ActivePlayerInfo {
  clientId: string;
  kind: PlayerKind;
  label: string;
  claimedAt: number;
  lastHeartbeatAt: number;
}

export interface ClientSummary {
  clientId: string;
  singerName: string;
  ip: string;
  isAdmin: boolean;
  isLocalhost: boolean;
  pairedAt: number;
  lastSeenAt: number;
}

export interface CacheItemSummary {
  videoId: string;
  trackId: string;
  sizeBytes: number;
  updatedAt: number;
}

export interface CacheStatusResponse {
  policy: CachePolicy;
  totalBytes: number;
  maxBytes: number;
  items: CacheItemSummary[];
}

export interface HistoryEntry {
  itemId: string;
  trackId: string;
  source: TrackSource;
  title: string;
  singerName: string;
  completedAt: number;
  skipped: boolean;
  failed: boolean;
  /** Optional Phase 2 extension hook */
  score?: number;
}

export interface RoomSettings {
  partyMode: boolean;
  adminPinEnabled: boolean;
  cachePolicy: CachePolicy;
  fairRotation: boolean;
  maxSongsPerGuest: number;
  showSplashClock: boolean;
  hideSplashUrl: boolean;
}

export interface RoomState {
  roomCode: string;
  hostUrl: string;
  remoteQrUrl: string;
  activePlayer: ActivePlayerInfo | null;
  playback: PlaybackState;
  queue: QueueItem[];
  settings: RoomSettings;
  capabilities: Capabilities;
  connectedClients: number;
  revision: number;
}

export interface ReactionEvent {
  id: string;
  kind: ReactionKind;
  singerName: string;
  sentAt: number;
}

export interface ScoreCard {
  itemId: string;
  singerName: string;
  title: string;
  score: number;
  tagline: string;
  shownAt: number;
}

export interface NoticeEvent {
  id: string;
  level: NoticeLevel;
  message: string;
  durationMs: number;
  action?: 'retry_or_search';
  failedItem?: {
    itemId: string;
    trackId: string;
    source: TrackSource;
    title: string;
    singerName: string;
    searchQuery: string;
  };
  createdAt: number;
}

export interface PlaybackTick {
  itemId: string | null;
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  updatedAt: number;
}
