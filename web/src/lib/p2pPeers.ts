import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import type { P2PMessage } from './webKaraoke';

const PEER_PREFIX = 'himig-ktv-room-';

export const P2P_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export const REMOTE_RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 8000] as const;

let peerCtorPromise: Promise<typeof Peer> | null = null;
function loadPeerCtor(): Promise<typeof Peer> {
  if (!peerCtorPromise) {
    peerCtorPromise = import('peerjs').then((mod) => mod.default);
  }
  return peerCtorPromise;
}

export class BrowserHostPeer {
  private peer: Peer | null = null;
  private readonly conns = new Map<string, DataConnection>();
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  constructor(
    private readonly roomCode: string,
    private readonly onMessage: (msg: P2PMessage, peerId: string) => void,
    private readonly onPeerCount: (count: number) => void,
    private readonly onStatus: (status: string) => void,
    private readonly onUnavailableId?: () => void,
  ) {}

  start(): void {
    if (this.peer || this.stopped) return;
    loadPeerCtor()
      .then((PeerCtor) => {
        if (this.stopped || this.peer) return;
        try {
          const peer = new PeerCtor(`${PEER_PREFIX}${this.roomCode}`, {
            config: { iceServers: P2P_ICE_SERVERS },
          });
          this.peer = peer;

          peer.on('open', () => {
            if (this.stopped) return;
            if (this.reconnectTimer !== null) {
              clearTimeout(this.reconnectTimer);
              this.reconnectTimer = null;
            }
            this.onStatus('P2P Ready — scan QR from any phone');
          });
          peer.on('disconnected', () => {
            if (this.stopped || peer.destroyed) return;
            this.onStatus('Reconnecting...');
            if (this.reconnectTimer !== null) return;
            this.reconnectTimer = setTimeout(() => {
              this.reconnectTimer = null;
              if (this.stopped || peer.destroyed || !peer.disconnected) return;
              try { peer.reconnect(); } catch { /* ignore */ }
            }, 1200);
          });
          peer.on('connection', (conn) => {
            if (this.stopped) {
              try { conn.close(); } catch { /* ignore */ }
              return;
            }
            conn.on('open', () => {
              if (this.stopped) return;
              this.conns.set(conn.peer, conn);
              this.onPeerCount(this.conns.size);
            });
            conn.on('data', (raw) => {
              if (!this.stopped && raw && typeof raw === 'object') this.onMessage(raw as P2PMessage, conn.peer);
            });
            const drop = () => {
              this.conns.delete(conn.peer);
              if (!this.stopped) this.onPeerCount(this.conns.size);
            };
            conn.on('close', drop);
            conn.on('error', drop);
          });
          peer.on('error', (err) => {
            if (this.stopped) return;
            const type = (err as { type?: string } | undefined)?.type;
            if (type === 'unavailable-id' && this.onUnavailableId) {
              this.onUnavailableId();
              return;
            }
            this.onStatus('Solo mode (P2P signaling unavailable right now)');
          });
        } catch {
          this.onStatus('Solo mode');
        }
      })
      .catch(() => {
        if (!this.stopped) this.onStatus('Solo mode');
      });
  }

  broadcast(msg: P2PMessage): void {
    for (const conn of this.conns.values()) {
      if (conn.open) {
        try { conn.send(msg); } catch { /* ignore send errors */ }
      }
    }
  }

  sendTo(peerId: string, msg: P2PMessage): boolean {
    const conn = this.conns.get(peerId);
    if (!conn?.open) return false;
    try {
      conn.send(msg);
      return true;
    } catch {
      return false;
    }
  }

  stop(): void {
    this.stopped = true;
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    for (const conn of this.conns.values()) {
      try { conn.close(); } catch { /* ignore */ }
    }
    this.conns.clear();
    try { this.peer?.destroy(); } catch { /* ignore */ }
    this.peer = null;
  }
}

export class BrowserRemotePeer {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private retryCount = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  constructor(
    private readonly roomCode: string,
    private readonly onMessage: (msg: P2PMessage) => void,
    private readonly onConnected: (ok: boolean, status: string) => void,
    private readonly onPeerId?: (peerId: string) => void,
  ) {}

  connect(): void {
    if (this.peer || this.stopped) return;
    this.onConnected(false, this.retryCount === 0 ? 'Connecting...' : 'Reconnecting...');
    loadPeerCtor()
      .then((PeerCtor) => {
        if (this.stopped || this.peer) return;
        try {
          const peer = new PeerCtor({ config: { iceServers: P2P_ICE_SERVERS } });
          this.peer = peer;
          peer.on('open', (id) => {
            if (this.stopped) return;
            this.onPeerId?.(id);
            this.openDataConnection(peer);
          });
          peer.on('error', () => {
            if (this.stopped) return;
            this.scheduleRetry();
          });
        } catch {
          this.onConnected(false, 'Offline');
        }
      })
      .catch(() => {
        if (!this.stopped) this.onConnected(false, 'Offline');
      });
  }

  private openDataConnection(peer: Peer): void {
    const target = `${PEER_PREFIX}${this.roomCode.toUpperCase()}`;
    const conn = peer.connect(target, { reliable: true });
    this.conn = conn;
    conn.on('open', () => {
      if (this.stopped) return;
      this.retryCount = 0;
      this.onConnected(true, 'Connected');
    });
    conn.on('data', (raw) => {
      if (raw && typeof raw === 'object') this.onMessage(raw as P2PMessage);
    });
    conn.on('close', () => { if (!this.stopped) this.scheduleRetry(); });
    conn.on('error', () => { if (!this.stopped) this.scheduleRetry(); });
  }

  private scheduleRetry(): void {
    if (this.stopped || this.retryTimer !== null) return;
    if (this.retryCount >= REMOTE_RECONNECT_DELAYS_MS.length) {
      this.onConnected(false, 'Offline');
      return;
    }
    const delay = REMOTE_RECONNECT_DELAYS_MS[this.retryCount];
    this.retryCount += 1;
    this.onConnected(false, 'Reconnecting...');
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.stopped) return;
      this.cleanupPeer();
      this.connect();
    }, delay);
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

  private cleanupPeer(): void {
    try { this.conn?.close(); } catch { /* ignore */ }
    try { this.peer?.destroy(); } catch { /* ignore */ }
    this.conn = null;
    this.peer = null;
  }

  stop(): void {
    this.stopped = true;
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.cleanupPeer();
  }
}
