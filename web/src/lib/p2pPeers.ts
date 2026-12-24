import { child, get, onChildAdded, onValue, onDisconnect, push, ref, remove, serverTimestamp, set, type Database, type Unsubscribe } from 'firebase/database';
import type { P2PMessage, StandaloneState } from './webKaraoke';
import { ensureFirebaseReady } from './firebaseClient';

const roomPath = (code: string) => `rooms/${code.toUpperCase()}`;
const timers = (setRef: Set<ReturnType<typeof setTimeout>>, refPath: ReturnType<typeof ref>, ms: number) => {
  const id = setTimeout(() => { setRef.delete(id); void remove(refPath); }, ms); setRef.add(id);
};

export class BrowserHostPeer {
  private stopped = false;
  private db?: Database;
  private root?: ReturnType<typeof ref>;
  private unsubs: Unsubscribe[] = [];
  private timers = new Set<ReturnType<typeof setTimeout>>();
  constructor(private roomCode: string, private onMessage: (msg: P2PMessage, peerId: string) => void, private onPeerCount: (count: number) => void, private onStatus: (ok: boolean, status: string) => void, private onPeerOpen?: (peerId: string) => void) {}
  async start(): Promise<void> {
    if (this.root || this.stopped) return;
    const code = this.roomCode.toUpperCase();
    try {
      const { db, uid } = await ensureFirebaseReady(); if (this.stopped) return;
      this.db = db; const root = ref(db, roomPath(code));
      if ((await get(root)).exists()) { this.onStatus(false, `Room code ${code} is busy`); return; }
      this.root = root;
      await set(child(root, 'meta'), { hostUid: uid, createdAt: serverTimestamp() });
      await onDisconnect(root).remove();
      let connected = false; const peers = new Map<string, boolean>();
      this.unsubs.push(onValue(ref(db, '.info/connected'), (s) => { connected = s.val() === true; this.onStatus(connected, connected ? 'P2P Ready — scan QR from any phone' : 'Reconnecting...'); }));
      this.unsubs.push(onValue(child(root, 'peers'), (s) => {
        const next = s.val() ?? {}; const ids = Object.keys(next).filter((id) => id !== uid);
        for (const id of ids) if (!peers.has(id)) this.onPeerOpen?.(id);
        peers.clear(); ids.forEach((id) => peers.set(id, true)); this.onPeerCount(ids.length);
      }));
      this.unsubs.push(onChildAdded(child(root, 'commands'), (s) => {
        const v = s.val(); if (!v || v.fromUid === uid) { void remove(s.ref); return; }
        this.onMessage(v.payload as P2PMessage, v.fromUid); void remove(s.ref);
      }));
    } catch (e) { this.onStatus(false, e instanceof Error ? e.message : 'Room sync unavailable'); }
  }
  broadcast(msg: P2PMessage): void {
    if (!this.db || !this.root) return;
    if (msg.type === 'state') void set(child(this.root, 'state'), msg.state);
    if (msg.type === 'reaction') { const r = push(child(this.root, 'reactions')); void set(r, { ...msg.reaction, createdAt: Date.now() }).then(() => timers(this.timers, r, 3000)); }
  }
  sendTo(peerId: string, msg: P2PMessage): boolean {
    if (msg.type !== 'notice' || !this.db || !this.root) return false;
    const n = push(child(this.root, `notices/${peerId}`)); void set(n, { message: msg.message, sentAt: Date.now() }).then(() => timers(this.timers, n, 4000)); return true;
  }
  stop(): void { this.stopped = true; this.unsubs.forEach((u) => u()); this.unsubs = []; this.timers.forEach(clearTimeout); this.timers.clear(); if (this.root) void remove(this.root); }
}

export class BrowserRemotePeer {
  private stopped = false; private db?: Database; private uid = ''; private unsubs: Unsubscribe[] = []; private joinTime = Date.now();
  constructor(private roomCode: string, private onMessage: (msg: P2PMessage) => void, private onConnected: (ok: boolean, status: string) => void, private onPeerId?: (peerId: string) => void) {}
  async connect(): Promise<void> {
    const code = this.roomCode.toUpperCase();
    try {
      const { db, uid } = await ensureFirebaseReady(); if (this.stopped) return;
      this.db = db; this.uid = uid; this.onPeerId?.(uid); const root = ref(db, roomPath(code));
      if (!(await get(child(root, 'meta'))).exists()) { this.onConnected(false, 'Room not found or offline'); return; }
      const presence = child(root, `peers/${uid}`); await set(presence, { joinedAt: serverTimestamp() }); await onDisconnect(presence).remove();
      this.unsubs.push(onValue(ref(db, '.info/connected'), (s) => this.onConnected(s.val() === true, s.val() === true ? `Connected to room ${code}` : 'Reconnecting...')));
      this.unsubs.push(onValue(child(root, 'state'), (s) => { if (!s.exists()) { this.onConnected(false, 'Host closed the room'); return; } this.onMessage({ type: 'state', state: s.val() as StandaloneState }); }));
      this.unsubs.push(onChildAdded(child(root, 'reactions'), (s) => { const v = s.val(); if (v?.createdAt && v.createdAt < this.joinTime) return; this.onMessage({ type: 'reaction', reaction: v }); }));
      this.unsubs.push(onChildAdded(child(root, `notices/${uid}`), (s) => { const v = s.val(); if (v?.message) this.onMessage({ type: 'notice', message: v.message }); void remove(s.ref); }));
    } catch (e) { this.onConnected(false, e instanceof Error ? e.message : 'Room sync unavailable'); }
  }
  send(msg: P2PMessage): boolean {
    if (!this.db) return false; const node = push(ref(this.db, `${roomPath(this.roomCode)}/commands`)); void set(node, { fromUid: this.uid, payload: msg, sentAt: serverTimestamp() }); return true;
  }
  stop(): void { this.stopped = true; this.unsubs.forEach((u) => u()); this.unsubs = []; if (this.db) void remove(ref(this.db, `${roomPath(this.roomCode)}/peers/${this.uid}`)); }
}
