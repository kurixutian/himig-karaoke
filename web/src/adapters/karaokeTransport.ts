import type { QueueItem, ReactionKind } from '@himig-karaoke/shared';

export interface KaraokeTransportCapabilities {
  canPickLocalFiles: boolean;
  canPitchShift: boolean;
  canTogglePartyMode: boolean;
  isStandaloneP2P: boolean;
}

export interface KaraokeTransportState {
  roomCode: string;
  connected: boolean;
  statusText: string;
  currentClientId: string;
  canManageAll: boolean;
  partyMode: boolean;
  isPlaying: boolean;
  tempo: number;
  current: QueueItem | null;
  queue: QueueItem[];
}

export interface AddYouTubeInput {
  videoId: string;
  title: string;
  channel: string;
  playNext: boolean;
  thumbnailUrl?: string;
  durationSec?: number | null;
}

export type KaraokeCommand = 'play' | 'pause' | 'toggle' | 'skip' | 'restart' | 'ended';

/**
 * Shared transport seam decoupling karaoke UI components from whether the room
 * runs over GitHub Pages P2P (PeerJS) or the Node/Android LAN SSE+REST server.
 */
export interface KaraokeTransport {
  capabilities: KaraokeTransportCapabilities;
  state: KaraokeTransportState;
  addYouTube: (input: AddYouTubeInput) => boolean;
  addLocalFiles?: (files: FileList) => void;
  removeQueueItem: (itemId: string) => Promise<void>;
  moveQueueItem: (itemId: string, dir: -1 | 1) => Promise<void>;
  command: (cmd: KaraokeCommand) => void;
  setTempo: (tempo: number) => void;
  sendReaction: (kind: ReactionKind) => void;
  setPartyMode?: (enabled: boolean) => void;
}
