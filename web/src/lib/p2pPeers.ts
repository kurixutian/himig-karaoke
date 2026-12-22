import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import type { P2PMessage } from './webKaraoke';

const PEER_PREFIX = 'himig-ktv-room-';

export const P2P_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

export const REMOTE_RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 8000] as const;
export const REMOTE_HANDSHAKE_TIMEOUT_MS = 10_000;

let peerCtorPromise: Promise<typeof Peer> | null = null;
export function loadPeerCtor(importer: () => Promise<{ default: typeof Peer }> = () => import('peerjs')): Promise<typeof Peer> {
  if (!peerCtorPromise) {
    peerCtorPromise = importer()
      .then((mod) => mod.default)
      .catch((err) => {
        peerCtorPromise = null;
        throw err;
      });
  }
  return peerCtorPromise;
}

export function resetPeerCtorCache(): void {
  peerCtorPromise = null;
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
    private readonly onStatus: (ok: boolean, status: string) => void,
    private readonly onUnavailableId?: () => void,
    private readonly onPeerOpen?: (peerId: string) => void,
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
            this.onStatus(true, 'P2P Ready — scan QR from any phone');
          });
          peer.on('disconnected', () => {
            if (this.stopped || peer.destroyed) return;
            this.onStatus(false, 'Reconnecting...');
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
              this.onPeerOpen?.(conn.peer);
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
            this.onStatus(false, 'Solo mode (P2P signaling unavailable right now)');
          });
        } catch {
          this.onStatus(false, 'Solo mode');
        }
      })
      .catch(() => {
        if (!this.stopped) this.onStatus(false, 'Solo mode');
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
  private handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  private iceFailed = false;
  private stopped = false;
  private readonly onOnline = () => {
    if (this.stopped) return;
    if (this.conn?.open) return;
    this.retryCount = 0;
    this.iceFailed = false;
    this.clearTimers();
    this.cleanupPeer();
    this.connect();
  };

  constructor(
    private readonly roomCode: string,
    private readonly onMessage: (msg: P2PMessage) => void,
    private readonly onConnected: (ok: boolean, status: string) => void,
    private readonly onPeerId?: (peerId: string) => void,
  ) {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onOnline);
    }
  }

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
          peer.on('disconnected', () => {
            if (this.stopped || peer.destroyed) return;
            this.scheduleRetry();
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

  private clearHandshakeTimer(): void {
    if (this.handshakeTimer !== null) {
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearHandshakeTimer();
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private openDataConnection(peer: Peer): void {
    this.clearHandshakeTimer();
    const target = `${PEER_PREFIX}${this.roomCode.toUpperCase()}`;
    const conn = peer.connect(target, { reliable: true });
    this.conn = conn;
    this.handshakeTimer = setTimeout(() => {
      this.handshakeTimer = null;
      if (this.stopped || this.conn !== conn || conn.open) return;
      try { conn.close(); } catch { /* ignore */ }
      this.scheduleRetry();
    }, REMOTE_HANDSHAKE_TIMEOUT_MS);

    conn.on('iceStateChanged', (iceState) => {
      if (this.stopped || this.conn !== conn) return;
      if (iceState === 'failed' || iceState === 'disconnected') {
        this.iceFailed = true;
        this.clearHandshakeTimer();
        this.scheduleRetry();
      }
    });

    conn.on('open', () => {
      if (this.stopped || this.conn !== conn) return;
      this.clearHandshakeTimer();
      this.retryCount = 0;
      this.iceFailed = false;
      this.onConnected(true, 'Connected');
    });
    conn.on('data', (raw) => {
      if (!this.stopped && raw && typeof raw === 'object') this.onMessage(raw as P2PMessage);
    });
    conn.on('close', () => {
      if (this.conn !== conn) return;
      this.clearHandshakeTimer();
      if (!this.stopped) this.scheduleRetry();
    });
    conn.on('error', () => {
      if (this.conn !== conn) return;
      this.clearHandshakeTimer();
      if (!this.stopped) this.scheduleRetry();
    });
  }

  private scheduleRetry(): void {
    if (this.stopped || this.retryTimer !== null) return;
    if (this.retryCount >= REMOTE_RECONNECT_DELAYS_MS.length) {
      this.onConnected(false, this.iceFailed ? 'Network blocked WebRTC (check same Wi-Fi / VPN)' : 'Offline');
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
    this.clearHandshakeTimer();
    try { this.conn?.close(); } catch { /* ignore */ }
    try { this.peer?.destroy(); } catch { /* ignore */ }
    this.conn = null;
    this.peer = null;
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.onOnline);
    }
    this.cleanupPeer();
  }
}
