import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import type { P2PMessage } from './webKaraoke';

const PEER_PREFIX = 'himig-ktv-room-';

export const P2P_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

export const REMOTE_RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 8000] as const;
export const REMOTE_HANDSHAKE_TIMEOUT_MS = 10_000;
export const REMOTE_ICE_DISCONNECT_GRACE_MS = 4_000;

export interface P2PDiagnostics {
  lastEvent: string;
  iceState: string;
  peerId?: string;
}

function formatPeerError(err: unknown): { type: string; label: string } {
  const rec = err as { type?: string; message?: string } | undefined;
  const type = typeof rec?.type === 'string' && rec.type ? rec.type : 'unknown';
  const msg = typeof rec?.message === 'string' && rec.message ? rec.message : '';
  return { type, label: msg ? `${type}: ${msg}` : type };
}

function formatDiagnostics(d: P2PDiagnostics): string {
  const parts = [`Last event: ${d.lastEvent}`, `ICE: ${d.iceState}`];
  if (d.peerId) parts.push(`Peer: ${d.peerId.slice(0, 12)}`);
  return parts.join(' · ');
}

let peerCtorPromise: Promise<typeof Peer> | null = null;
export function loadPeerCtor(
  importer: () => Promise<{ default?: typeof Peer; Peer?: typeof Peer }> = () => import('peerjs'),
): Promise<typeof Peer> {
  if (!peerCtorPromise) {
    peerCtorPromise = importer()
      .then((mod) => {
        const ctor = mod.default ?? mod.Peer;
        if (!ctor) throw new Error('PeerJS constructor export missing');
        return ctor;
      })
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
  private diag: P2PDiagnostics = { lastEvent: 'init', iceState: 'idle' };

  constructor(
    private readonly roomCode: string,
    private readonly onMessage: (msg: P2PMessage, peerId: string) => void,
    private readonly onPeerCount: (count: number) => void,
    private readonly onStatus: (ok: boolean, status: string) => void,
    private readonly onUnavailableId?: () => void,
    private readonly onPeerOpen?: (peerId: string) => void,
    private readonly onDiagnostic?: (summary: string) => void,
  ) {}

  private reportDiag(patch: Partial<P2PDiagnostics>): void {
    this.diag = { ...this.diag, ...patch };
    this.onDiagnostic?.(formatDiagnostics(this.diag));
  }

  start(): void {
    if (this.peer || this.stopped) return;
    this.reportDiag({ lastEvent: 'host-starting' });
    loadPeerCtor()
      .then((PeerCtor) => {
        if (this.stopped || this.peer) return;
        try {
          const peer = new PeerCtor(`${PEER_PREFIX}${this.roomCode}`, {
            config: { iceServers: P2P_ICE_SERVERS },
          });
          this.peer = peer;

          peer.on('open', (id) => {
            if (this.stopped || this.peer !== peer) return;
            if (this.reconnectTimer !== null) {
              clearTimeout(this.reconnectTimer);
              this.reconnectTimer = null;
            }
            this.reportDiag({ lastEvent: 'signaling-open', peerId: id });
            this.onStatus(true, 'P2P Ready — scan QR from any phone');
          });
          peer.on('disconnected', () => {
            if (this.stopped || this.peer !== peer || peer.destroyed) return;
            this.reportDiag({ lastEvent: 'socket-disconnected' });
            this.onStatus(false, 'Reconnecting...');
            if (this.reconnectTimer !== null) return;
            this.reconnectTimer = setTimeout(() => {
              this.reconnectTimer = null;
              if (this.stopped || this.peer !== peer || peer.destroyed || !peer.disconnected) return;
              try { peer.reconnect(); } catch { /* ignore */ }
            }, 1200);
          });
          peer.on('connection', (conn) => {
            if (this.stopped || this.peer !== peer) {
              try { conn.close(); } catch { /* ignore */ }
              return;
            }
            this.reportDiag({ lastEvent: 'incoming-conn', peerId: conn.peer });
            conn.on('iceStateChanged', (iceState) => {
              if (this.stopped || this.peer !== peer) return;
              this.reportDiag({ lastEvent: `ice-${iceState}`, iceState, peerId: conn.peer });
            });
            conn.on('open', () => {
              if (this.stopped || this.peer !== peer) return;
              this.conns.set(conn.peer, conn);
              this.reportDiag({ lastEvent: 'peer-open', iceState: 'connected', peerId: conn.peer });
              this.onPeerCount(this.conns.size);
              this.onPeerOpen?.(conn.peer);
            });
            conn.on('data', (raw) => {
              if (!this.stopped && this.peer === peer && raw && typeof raw === 'object') {
                this.onMessage(raw as P2PMessage, conn.peer);
              }
            });
            const drop = () => {
              this.conns.delete(conn.peer);
              if (!this.stopped && this.peer === peer) {
                this.reportDiag({ lastEvent: 'peer-closed', peerId: conn.peer });
                this.onPeerCount(this.conns.size);
              }
            };
            conn.on('close', drop);
            conn.on('error', drop);
          });
          peer.on('error', (err) => {
            if (this.stopped || this.peer !== peer) return;
            const info = formatPeerError(err);
            this.reportDiag({ lastEvent: `error(${info.type})` });
            if (info.type === 'unavailable-id' && this.onUnavailableId) {
              this.onUnavailableId();
              return;
            }
            this.onStatus(false, 'Solo mode (P2P signaling unavailable right now)');
          });
        } catch {
          this.reportDiag({ lastEvent: 'host-init-error' });
          this.onStatus(false, 'Solo mode');
        }
      })
      .catch(() => {
        if (!this.stopped) {
          this.reportDiag({ lastEvent: 'peerjs-load-error' });
          this.onStatus(false, 'Solo mode');
        }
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
    const peer = this.peer;
    this.peer = null;
    const activeConns = Array.from(this.conns.values());
    this.conns.clear();
    for (const conn of activeConns) {
      try { conn.close(); } catch { /* ignore */ }
    }
    try { peer?.destroy(); } catch { /* ignore */ }
  }
}

export class BrowserRemotePeer {
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private retryCount = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  private iceGraceTimer: ReturnType<typeof setTimeout> | null = null;
  private lastErrorType: string | null = null;
  private iceFailed = false;
  private stopped = false;
  private diag: P2PDiagnostics = { lastEvent: 'init', iceState: 'idle' };
  private readonly onOnline = () => {
    if (this.stopped) return;
    if (this.conn?.open) return;
    this.retryCount = 0;
    this.iceFailed = false;
    this.lastErrorType = null;
    this.clearTimers();
    this.cleanupPeer();
    this.reportDiag({ lastEvent: 'browser-online', iceState: 'idle' });
    this.connect();
  };

  constructor(
    private readonly roomCode: string,
    private readonly onMessage: (msg: P2PMessage) => void,
    private readonly onConnected: (ok: boolean, status: string) => void,
    private readonly onPeerId?: (peerId: string) => void,
    private readonly onDiagnostic?: (summary: string) => void,
  ) {
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.onOnline);
    }
  }

  private reportDiag(patch: Partial<P2PDiagnostics>): void {
    this.diag = { ...this.diag, ...patch };
    this.onDiagnostic?.(formatDiagnostics(this.diag));
  }

  connect(): void {
    if (this.peer || this.stopped) return;
    this.onConnected(false, this.retryCount === 0 ? 'Connecting...' : 'Reconnecting...');
    this.reportDiag({ lastEvent: 'connecting-signaling' });
    loadPeerCtor()
      .then((PeerCtor) => {
        if (this.stopped || this.peer) return;
        try {
          const peer = new PeerCtor({ config: { iceServers: P2P_ICE_SERVERS } });
          this.peer = peer;
          peer.on('open', (id) => {
            if (this.stopped || this.peer !== peer) return;
            this.onPeerId?.(id);
            this.reportDiag({ lastEvent: 'signaling-open', peerId: id });
            this.openDataConnection(peer);
          });
          peer.on('disconnected', () => {
            if (this.stopped || this.peer !== peer || peer.destroyed) return;
            this.reportDiag({ lastEvent: 'socket-disconnected' });
            this.scheduleRetry();
          });
          peer.on('error', (err) => {
            if (this.stopped || this.peer !== peer) return;
            const info = formatPeerError(err);
            this.lastErrorType = info.type;
            this.reportDiag({ lastEvent: info.type });
            if (info.type === 'peer-unavailable') {
              this.clearHandshakeTimer();
              this.clearIceGraceTimer();
              this.scheduleRetry(`Host not found (${this.roomCode.toUpperCase()})`);
              return;
            }
            this.scheduleRetry();
          });
        } catch {
          this.reportDiag({ lastEvent: 'remote-init-error' });
          this.onConnected(false, 'Offline');
        }
      })
      .catch(() => {
        if (!this.stopped) {
          this.reportDiag({ lastEvent: 'peerjs-load-error' });
          this.onConnected(false, 'Offline');
        }
      });
  }

  private clearHandshakeTimer(): void {
    if (this.handshakeTimer !== null) {
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
  }

  private clearIceGraceTimer(): void {
    if (this.iceGraceTimer !== null) {
      clearTimeout(this.iceGraceTimer);
      this.iceGraceTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearHandshakeTimer();
    this.clearIceGraceTimer();
    if (this.retryTimer !== null) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private openDataConnection(peer: Peer): void {
    this.clearHandshakeTimer();
    this.clearIceGraceTimer();
    const target = `${PEER_PREFIX}${this.roomCode.toUpperCase()}`;
    this.reportDiag({ lastEvent: 'connecting-to-host', iceState: 'new' });
    const conn = peer.connect(target, { reliable: true });
    this.conn = conn;
    this.handshakeTimer = setTimeout(() => {
      this.handshakeTimer = null;
      if (this.stopped || this.conn !== conn || conn.open) return;
      this.reportDiag({ lastEvent: 'timeout' });
      try { conn.close(); } catch { /* ignore */ }
      this.scheduleRetry();
    }, REMOTE_HANDSHAKE_TIMEOUT_MS);

    conn.on('iceStateChanged', (iceState) => {
      if (this.stopped || this.conn !== conn) return;
      this.reportDiag({ lastEvent: `ice-${iceState}`, iceState });
      if (iceState === 'connected' || iceState === 'completed') {
        this.iceFailed = false;
        this.clearIceGraceTimer();
        return;
      }
      if (iceState === 'disconnected') {
        if (this.iceGraceTimer !== null) return;
        this.iceGraceTimer = setTimeout(() => {
          this.iceGraceTimer = null;
          if (this.stopped || this.conn !== conn) return;
          this.iceFailed = true;
          this.clearHandshakeTimer();
          this.scheduleRetry();
        }, REMOTE_ICE_DISCONNECT_GRACE_MS);
        return;
      }
      if (iceState === 'failed' || iceState === 'closed') {
        this.iceFailed = true;
        this.clearHandshakeTimer();
        this.clearIceGraceTimer();
        this.scheduleRetry();
      }
    });

    conn.on('open', () => {
      if (this.stopped || this.conn !== conn) return;
      this.clearTimers();
      this.retryCount = 0;
      this.iceFailed = false;
      this.lastErrorType = null;
      this.reportDiag({ lastEvent: 'connected', iceState: 'connected' });
      this.onConnected(true, 'Connected');
    });
    conn.on('data', (raw) => {
      if (!this.stopped && this.conn === conn && raw && typeof raw === 'object') {
        this.onMessage(raw as P2PMessage);
      }
    });
    conn.on('close', () => {
      if (this.conn !== conn) return;
      this.clearHandshakeTimer();
      this.clearIceGraceTimer();
      this.reportDiag({ lastEvent: 'conn-closed' });
      if (!this.stopped) this.scheduleRetry();
    });
    conn.on('error', (err) => {
      if (this.conn !== conn) return;
      const info = formatPeerError(err);
      this.lastErrorType = info.type;
      this.clearHandshakeTimer();
      this.clearIceGraceTimer();
      this.reportDiag({ lastEvent: `conn-error(${info.type})` });
      if (!this.stopped) this.scheduleRetry();
    });
  }

  private scheduleRetry(overrideStatus?: string): void {
    if (this.stopped || this.retryTimer !== null) return;
    if (this.retryCount >= REMOTE_RECONNECT_DELAYS_MS.length) {
      const msg =
        this.lastErrorType === 'peer-unavailable'
          ? `Room ${this.roomCode.toUpperCase()} not found on signaling server`
          : this.iceFailed
            ? 'Network blocked WebRTC (check same Wi-Fi / VPN)'
            : 'Offline';
      this.onConnected(false, msg);
      return;
    }
    const delay = REMOTE_RECONNECT_DELAYS_MS[this.retryCount];
    this.retryCount += 1;
    this.onConnected(false, overrideStatus ?? 'Reconnecting...');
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
    this.clearIceGraceTimer();
    // Detach references BEFORE closing/destroying so synchronous close/error/disconnected events cannot recurse into scheduleRetry().
    const conn = this.conn;
    const peer = this.peer;
    this.conn = null;
    this.peer = null;
    try { conn?.close(); } catch { /* ignore */ }
    try { peer?.destroy(); } catch { /* ignore */ }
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
