import Peer, { type DataConnection } from 'peerjs';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  pickScoreTagline,
  sanitizeSingerName,
  type HistoryEntry,
  type QueueItem,
  type ReactionEvent,
  type ReactionKind,
  type ScoreCard,
} from '@himig-karaoke/shared';

export interface StandaloneTrack {
  id: string;
  source: 'local' | 'youtube';
  title: string;
  subtitle: string;
  singerName: string;
  videoId?: string;
  thumbnailUrl?: string;
  objectUrl?: string;
  isVideo: boolean;
  durationSec: number | null;
  addedAt: number;
}

export interface StandaloneState {
  roomCode: string;
  current: StandaloneTrack | null;
  queue: StandaloneTrack[];
  isPlaying: boolean;
  tempo: number;
  history: HistoryEntry[];
  connectedPeers: number;
}

export type P2PMessage =
  | { type: 'state'; state: StandaloneState }
  | { type: 'reaction'; reaction: ReactionEvent }
  | { type: 'score'; score: ScoreCard }
  | { type: 'add_yt'; videoId: string; title: string; subtitle: string; singerName: string; thumbnailUrl?: string; playNext?: boolean }
  | { type: 'remove'; id: string }
  | { type: 'move'; id: string; dir: -1 | 1 }
  | { type: 'cmd'; command: 'toggle' | 'skip' | 'restart' | 'ended'; tempo?: number }
  | { type: 'send_reaction'; kind: ReactionKind; singerName: string };

const PEER_PREFIX = 'himig-ktv-room-';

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
    history: [],
    connectedPeers: 0,
  };
}

export function toQueueItem(track: StandaloneTrack): QueueItem {
  return {
    itemId: track.id,
    trackId: track.videoId ? `yt_${track.videoId}` : track.id,
    source: track.source,
    title: track.title,
    subtitle: track.subtitle,
    singerName: track.singerName,
    ownerClientId: 'browser',
    durationSec: track.durationSec,
    isVideo: track.isVideo,
    thumbnailUrl: track.thumbnailUrl ?? (track.videoId ? `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg` : undefined),
    addedAt: track.addedAt,
    resolveStatus: 'ready',
  };
}

export function makeScoreCard(track: StandaloneTrack): ScoreCard {
  const score = 78 + Math.floor(Math.random() * 23);
  return {
    itemId: track.id,
    singerName: track.singerName,
    title: track.title,
    score,
    tagline: pickScoreTagline(score),
    shownAt: Date.now(),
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

export class BrowserHostPeer {
  private peer: Peer | null = null;
  private readonly conns = new Map<string, DataConnection>();

  constructor(
    private readonly roomCode: string,
    private readonly onMessage: (msg: P2PMessage) => void,
    private readonly onPeerCount: (count: number) => void,
    private readonly onStatus: (status: string) => void,
  ) {}

  start(): void {
    if (this.peer) return;
    try {
      const peer = new Peer(`${PEER_PREFIX}${this.roomCode}`);
      this.peer = peer;

      peer.on('open', () => this.onStatus('P2P Ready — scan QR from any phone'));
      peer.on('disconnected', () => {
        this.onStatus('Reconnecting P2P...');
        try {
          peer.reconnect();
        } catch {
          // ignore
        }
      });
      peer.on('connection', (conn) => {
        conn.on('open', () => {
          this.conns.set(conn.peer, conn);
          this.onPeerCount(this.conns.size);
        });
        conn.on('data', (raw) => {
          if (raw && typeof raw === 'object') {
            this.onMessage(raw as P2PMessage);
          }
        });
        const drop = () => {
          this.conns.delete(conn.peer);
          this.onPeerCount(this.conns.size);
        };
        conn.on('close', drop);
        conn.on('error', drop);
      });
      peer.on('error', () => {
        this.onStatus('Solo mode (P2P signaling unavailable right now)');
      });
    } catch {
      this.onStatus('Solo mode');
    }
  }

  broadcast(msg: P2PMessage): void {
    for (const conn of this.conns.values()) {
      if (conn.open) {
        try {
          conn.send(msg);
        } catch {
          // ignore send errors
        }
      }
    }
  }

  stop(): void {
    for (const conn of this.conns.values()) {
      try {
        conn.close();
      } catch {
        // ignore
      }
    }
    this.conns.clear();
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.peer = null;
  }
}

export class BrowserRemotePeer {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;

  constructor(
    private readonly roomCode: string,
    private readonly onMessage: (msg: P2PMessage) => void,
    private readonly onConnected: (ok: boolean, status: string) => void,
  ) {}

  connect(): void {
    if (this.peer) return;
    try {
      const peer = new Peer();
      this.peer = peer;
      peer.on('open', () => {
        const conn = peer.connect(`${PEER_PREFIX}${this.roomCode.toUpperCase()}`, { reliable: true });
        this.conn = conn;
        conn.on('open', () => this.onConnected(true, `Connected to room ${this.roomCode.toUpperCase()}`));
        conn.on('data', (raw) => {
          if (raw && typeof raw === 'object') this.onMessage(raw as P2PMessage);
        });
        conn.on('close', () => this.onConnected(false, 'Disconnected from TV'));
        conn.on('error', () => this.onConnected(false, 'Could not reach room code'));
      });
      peer.on('error', () => this.onConnected(false, 'Room not found or offline'));
    } catch {
      this.onConnected(false, 'WebRTC unavailable in this browser');
    }
  }

  send(msg: P2PMessage): boolean {
    if (!this.conn?.open) return false;
    try {
      this.conn.send(msg);
      return true;
    } catch {
      return false;
    }
  }

  stop(): void {
    try {
      this.conn?.close();
    } catch {
      // ignore
    }
    try {
      this.peer?.destroy();
    } catch {
      // ignore
    }
    this.conn = null;
    this.peer = null;
  }
}
