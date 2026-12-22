import Peer, { type DataConnection } from 'peerjs';
import type { P2PMessage } from './webKaraoke';

const PEER_PREFIX = 'himig-ktv-room-';

export class BrowserHostPeer {
  private peer: Peer | null = null;
  private readonly conns = new Map<string, DataConnection>();
  private stopped = false;

  constructor(
    private readonly roomCode: string,
    private readonly onMessage: (msg: P2PMessage, peerId: string) => void,
    private readonly onPeerCount: (count: number) => void,
    private readonly onStatus: (ok: boolean, status: string) => void,
    private readonly onPeerOpen?: (peerId: string) => void,
  ) {}

  start(): void {
    if (this.peer || this.stopped) return;
    try {
      const peer = new Peer(`${PEER_PREFIX}${this.roomCode}`);
      this.peer = peer;

      peer.on('open', () => {
        if (this.stopped || this.peer !== peer) return;
        this.onStatus(true, 'P2P Ready — scan QR from any phone');
      });
      peer.on('disconnected', () => {
        if (this.stopped || this.peer !== peer || peer.destroyed) return;
        this.onStatus(false, 'Reconnecting P2P...');
        try { peer.reconnect(); } catch { /* ignore */ }
      });
      peer.on('connection', (conn) => {
        if (this.stopped || this.peer !== peer) {
          try { conn.close(); } catch { /* ignore */ }
          return;
        }
        conn.on('open', () => {
          if (this.stopped || this.peer !== peer) return;
          this.conns.set(conn.peer, conn);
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
          if (!this.stopped && this.peer === peer) this.onPeerCount(this.conns.size);
        };
        conn.on('close', drop);
        conn.on('error', drop);
      });
      peer.on('error', (err) => {
        if (this.stopped || this.peer !== peer) return;
        const type = (err as { type?: string } | undefined)?.type;
        this.onStatus(
          false,
          type === 'unavailable-id'
            ? `Room code ${this.roomCode} is busy`
            : 'Solo mode (P2P signaling unavailable right now)',
        );
      });
    } catch {
      this.onStatus(false, 'Solo mode');
    }
  }

  broadcast(msg: P2PMessage): void {
    for (const conn of this.conns.values()) {
      if (conn.open) {
        try { conn.send(msg); } catch { /* ignore */ }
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
  private stopped = false;

  constructor(
    private readonly roomCode: string,
    private readonly onMessage: (msg: P2PMessage) => void,
    private readonly onConnected: (ok: boolean, status: string) => void,
    private readonly onPeerId?: (peerId: string) => void,
  ) {}

  connect(): void {
    if (this.peer || this.stopped) return;
    try {
      const code = this.roomCode.toUpperCase();
      const peer = new Peer();
      this.peer = peer;
      peer.on('open', (id) => {
        if (this.stopped || this.peer !== peer) return;
        this.onPeerId?.(id);
        const conn = peer.connect(`${PEER_PREFIX}${code}`, { reliable: true });
        this.conn = conn;
        conn.on('open', () => {
          if (this.stopped || this.conn !== conn) return;
          this.onConnected(true, `Connected to room ${code}`);
        });
        conn.on('data', (raw) => {
          if (!this.stopped && this.conn === conn && raw && typeof raw === 'object') {
            this.onMessage(raw as P2PMessage);
          }
        });
        conn.on('close', () => {
          if (!this.stopped && this.conn === conn) this.onConnected(false, 'Disconnected from TV');
        });
        conn.on('error', () => {
          if (!this.stopped && this.conn === conn) this.onConnected(false, 'Could not reach room code');
        });
      });
      peer.on('error', (err) => {
        if (this.stopped || this.peer !== peer) return;
        const type = (err as { type?: string } | undefined)?.type;
        this.onConnected(false, type === 'peer-unavailable' ? 'Room not found or offline' : (type || 'Connection error'));
      });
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
    this.stopped = true;
    const conn = this.conn;
    const peer = this.peer;
    this.conn = null;
    this.peer = null;
    try { conn?.close(); } catch { /* ignore */ }
    try { peer?.destroy(); } catch { /* ignore */ }
  }
}
