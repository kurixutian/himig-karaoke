import { child, get, onChildAdded, onValue, onDisconnect, push, ref, remove, serverTimestamp, set, update, type Database, type Unsubscribe } from 'firebase/database';
import type { P2PMessage, RoomGuest, StandaloneState } from './webKaraoke';
import { ensureFirebaseReady } from './firebaseClient';

const roomPath = (code: string) => `rooms/${code.toUpperCase()}`;
export function isRoomFull(peerCount: number, maxGuests: number | null): boolean {
  return maxGuests !== null && maxGuests > 0 && peerCount >= maxGuests;
}
export function canJoinBeforePresence(peerIds: string[], uid: string, maxGuests: number | null): boolean {
  return !isRoomFull(peerIds.filter((id) => id !== uid).length, maxGuests);
}
export async function getRejoinableRoomCode(storedCode: string | null, isActive: (code: string) => Promise<boolean>): Promise<string> {
  const code = storedCode?.trim().toUpperCase() ?? '';
  return code.length >= 4 && await isActive(code) ? code : '';
}
export async function isRoomActive(code: string): Promise<boolean> {
  try {
    const { db } = await ensureFirebaseReady();
    return (await get(child(ref(db, roomPath(code)), 'meta'))).exists();
  } catch { return false; }
}
function toNormalizedArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (value && typeof value === 'object') return Object.values(value).filter(Boolean);
  return [];
}

export function normalizeStandaloneState(raw: unknown, fallbackRoomCode: string): StandaloneState {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const queue = toNormalizedArray(value.queue);
  const guests: RoomGuest[] = toNormalizedArray(value.guests)
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .filter((item) => typeof item.uid === 'string' && item.uid.trim().length > 0)
    .map((item) => ({
      uid: (item.uid as string).trim(),
      name: typeof item.name === 'string' && item.name.trim() ? item.name.trim().slice(0, 32) : 'Guest',
      ...(typeof item.avatarId === 'string' && item.avatarId ? { avatarId: item.avatarId } : {}),
      joinedAt: typeof item.joinedAt === 'number' && Number.isFinite(item.joinedAt) ? item.joinedAt : 0,
    }));
  return {
    ...value,
    roomCode: typeof value.roomCode === 'string' ? value.roomCode : fallbackRoomCode,
    current: value.current ?? null,
    queue,
    isPlaying: Boolean(value.isPlaying),
    tempo: typeof value.tempo === 'number' ? value.tempo : 1,
    partyMode: Boolean(value.partyMode),
    connectedPeers: typeof value.connectedPeers === 'number' ? value.connectedPeers : 0,
    positionSec: typeof value.positionSec === 'number' ? value.positionSec : 0,
    durationSec: typeof value.durationSec === 'number' ? value.durationSec : 0,
    progressUpdatedAt: typeof value.progressUpdatedAt === 'number' ? value.progressUpdatedAt : undefined,
    history: toNormalizedArray(value.history),
    playedKeys: toNormalizedArray(value.playedKeys).filter((x): x is string => typeof x === 'string'),
    playedHistory: toNormalizedArray(value.playedHistory).filter((x): x is string => typeof x === 'string'),
    allowMultipleReserves: Boolean(value.allowMultipleReserves),
    autoPlayNext: value.autoPlayNext !== false,
    maxSongsPerGuest: typeof value.maxSongsPerGuest === 'number' ? value.maxSongsPerGuest : null,
    maxGuests: typeof value.maxGuests === 'number' ? value.maxGuests : null,
    roomLocked: Boolean(value.roomLocked),
    guests,
  } as StandaloneState;
}
const stripUndefined = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map((item) => item === undefined ? null : stripUndefined(item));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) => [key, stripUndefined(item)]));
  return value;
};
const timers = (setRef: Set<ReturnType<typeof setTimeout>>, refPath: ReturnType<typeof ref>, ms: number) => {
  const id = setTimeout(() => { setRef.delete(id); void remove(refPath); }, ms); setRef.add(id);
};

export class BrowserHostPeer {
  private stopped = false;
  private db?: Database;
  private root?: ReturnType<typeof ref>;
  private unsubs: Unsubscribe[] = [];
  private timers = new Set<ReturnType<typeof setTimeout>>();
  constructor(
    private roomCode: string,
    private onMessage: (msg: P2PMessage, peerId: string) => void,
    private onPeerCount: (count: number) => void,
    private onStatus: (ok: boolean, status: string) => void,
    private onPeerOpen?: (peerId: string) => void,
    private onGuestsChange?: (guests: RoomGuest[]) => void,
  ) {}
  async start(): Promise<void> {
    if (this.root || this.stopped) return;
    const code = this.roomCode.toUpperCase();
    try {
      const { db, uid } = await ensureFirebaseReady(); if (this.stopped) return;
      this.db = db; const root = ref(db, roomPath(code));
      if ((await get(root)).exists()) { this.onStatus(false, `Room code ${code} is busy`); return; }
      this.root = root;
      await set(child(root, 'meta'), stripUndefined({ hostUid: uid, createdAt: serverTimestamp(), online: true, lastSeen: serverTimestamp() }));
      await onDisconnect(child(root, 'meta/online')).set(false);
      await onDisconnect(child(root, 'meta/lastSeen')).set(serverTimestamp());
      let connected = false; const peers = new Map<string, boolean>();
      this.unsubs.push(onValue(ref(db, '.info/connected'), (s) => { connected = s.val() === true; this.onStatus(connected, connected ? 'P2P Ready — scan QR from any phone' : 'Reconnecting...'); }));
      this.unsubs.push(onValue(child(root, 'peers'), (s) => {
        const rawPeers = s.val();
        const next = (rawPeers && typeof rawPeers === 'object' ? rawPeers : {}) as Record<string, Record<string, unknown> | undefined>;
        const ids = Object.keys(next).filter((id) => id !== uid);
        for (const id of ids) if (!peers.has(id)) this.onPeerOpen?.(id);
        peers.clear(); ids.forEach((id) => peers.set(id, true)); this.onPeerCount(ids.length);
        const guestList: RoomGuest[] = ids.map((id) => {
          const v = next[id];
          const avatarId = typeof v?.avatarId === 'string' && v.avatarId ? v.avatarId : undefined;
          return {
            uid: id,
            name: typeof v?.name === 'string' && v.name.trim() ? v.name.trim().slice(0, 32) : 'Guest',
            ...(avatarId ? { avatarId } : {}),
            joinedAt: typeof v?.joinedAt === 'number' && Number.isFinite(v.joinedAt) ? v.joinedAt : 0,
          };
        });
        this.onGuestsChange?.(guestList);
      }));
      this.unsubs.push(onChildAdded(child(root, 'commands'), (s) => {
        const v = s.val(); if (!v || v.fromUid === uid) { void remove(s.ref); return; }
        this.onMessage(v.payload as P2PMessage, v.fromUid); void remove(s.ref);
      }));
    } catch (e) { this.onStatus(false, e instanceof Error ? e.message : 'Room sync unavailable'); }
  }
  broadcast(msg: P2PMessage): void {
    if (!this.db || !this.root) return;
    if (msg.type === 'state') void set(child(this.root, 'state'), stripUndefined(msg.state));
    if (msg.type === 'reaction') { const r = push(child(this.root, 'reactions')); void set(r, stripUndefined({ ...msg.reaction, createdAt: Date.now() })).then(() => timers(this.timers, r, 3000)); }
  }
  broadcastClock(clock: { positionSec: number; durationSec: number; isPlaying: boolean; progressUpdatedAt: number }): void {
    if (!this.db || !this.root) return;
    void update(child(this.root, 'state'), stripUndefined(clock) as Record<string, unknown>);
  }
  kickGuest(guestUid: string): boolean {
    if (!this.db || !this.root || !guestUid) return false;
    this.sendTo(guestUid, { type: 'notice', message: 'You were removed from the room by the host.' });
    void remove(child(this.root, `peers/${guestUid}`));
    return true;
  }
  sendTo(peerId: string, msg: P2PMessage): boolean {
    if (msg.type !== 'notice' || !this.db || !this.root) return false;
    const n = push(child(this.root, `notices/${peerId}`)); void set(n, stripUndefined({ message: msg.message, sentAt: Date.now() })).then(() => timers(this.timers, n, 4000)); return true;
  }
  stop(): void { this.stopped = true; this.unsubs.forEach((u) => u()); this.unsubs = []; this.timers.forEach(clearTimeout); this.timers.clear(); if (this.root) void remove(this.root); }
}

export class BrowserRemotePeer {
  private stopped = false; private db?: Database; private uid = ''; private unsubs: Unsubscribe[] = []; private joinTime = Date.now();
  constructor(
    private roomCode: string,
    private onMessage: (msg: P2PMessage) => void,
    private onConnected: (ok: boolean, status: string) => void,
    private onPeerId?: (peerId: string) => void,
    private profile?: { name?: string; avatarId?: string },
  ) {}
  async connect(): Promise<void> {
    const code = this.roomCode.toUpperCase();
    try {
      const { db, uid } = await ensureFirebaseReady(); if (this.stopped) return;
      this.db = db; this.uid = uid; this.onPeerId?.(uid); const root = ref(db, roomPath(code));
      if (!(await get(child(root, 'meta'))).exists()) { this.onConnected(false, 'Room not found or offline'); return; }
      const roomState = (await get(child(root, 'state'))).val() as { maxGuests?: unknown; roomLocked?: unknown } | null;
      if (roomState?.roomLocked === true) {
        this.onConnected(false, 'Room is locked by host'); return;
      }
      const existingPeers = (await get(child(root, 'peers'))).val() as Record<string, unknown> | null;
      const maxGuests = typeof roomState?.maxGuests === 'number' ? roomState.maxGuests : null;
      if (!canJoinBeforePresence(Object.keys(existingPeers ?? {}), uid, maxGuests)) {
        this.onConnected(false, 'Room is full'); return;
      }
      const presence = child(root, `peers/${uid}`);
      await set(presence, stripUndefined({
        joinedAt: serverTimestamp(),
        name: (this.profile?.name?.trim() || 'Guest').slice(0, 32),
        ...(this.profile?.avatarId ? { avatarId: this.profile.avatarId } : {}),
      }));
      if (maxGuests !== null && maxGuests > 0) {
        const afterPeers = ((await get(child(root, 'peers'))).val() as Record<string, { joinedAt?: number }> | null) ?? {};
        const ranked = Object.entries(afterPeers).sort(([aId, aVal], [bId, bVal]) => {
          const aTime = typeof aVal?.joinedAt === 'number' ? aVal.joinedAt : Number.MAX_SAFE_INTEGER;
          const bTime = typeof bVal?.joinedAt === 'number' ? bVal.joinedAt : Number.MAX_SAFE_INTEGER;
          return aTime - bTime || aId.localeCompare(bId);
        });
        const myRank = ranked.findIndex(([id]) => id === uid);
        if (myRank >= maxGuests) {
          await remove(presence);
          this.onConnected(false, 'Room is full'); return;
        }
      }
      await onDisconnect(presence).remove();
      this.unsubs.push(onValue(ref(db, '.info/connected'), (s) => this.onConnected(s.val() === true, s.val() === true ? `Connected to room ${code}` : 'Reconnecting...')));
      this.unsubs.push(onValue(child(root, 'state'), (s) => { if (!s.exists()) { this.onConnected(false, 'Host closed the room'); return; } this.onMessage({ type: 'state', state: normalizeStandaloneState(s.val(), code) }); }));
      this.unsubs.push(onChildAdded(child(root, 'reactions'), (s) => { const v = s.val(); if (v?.createdAt && v.createdAt < this.joinTime) return; this.onMessage({ type: 'reaction', reaction: v }); }));
      this.unsubs.push(onChildAdded(child(root, `notices/${uid}`), (s) => { const v = s.val(); if (v?.message) this.onMessage({ type: 'notice', message: v.message }); void remove(s.ref); }));
    } catch (e) { this.onConnected(false, e instanceof Error ? e.message : 'Room sync unavailable'); }
  }
  send(msg: P2PMessage): boolean {
    if (!this.db) return false; const node = push(ref(this.db, `${roomPath(this.roomCode)}/commands`)); void set(node, stripUndefined({ fromUid: this.uid, payload: msg, sentAt: serverTimestamp() })); return true;
  }
  stop(): void { this.stopped = true; this.unsubs.forEach((u) => u()); this.unsubs = []; if (this.db) void remove(ref(this.db, `${roomPath(this.roomCode)}/peers/${this.uid}`)); }
}
