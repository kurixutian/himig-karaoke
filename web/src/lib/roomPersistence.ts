import type { StandaloneState, StandaloneTrack } from './webKaraoke';

export const ROOM_SESSION_STORAGE_KEY = 'himig_ktv_room_session_v1';
export const ROOM_LOCAL_FALLBACK_KEY = 'himig_ktv_room_fallback_v1';
export const ROOM_PERSIST_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export type PersistedRoomRole = 'host' | 'remote';

export interface PersistedRoomSnapshot {
  roomCode: string;
  role: PersistedRoomRole;
  queue: StandaloneTrack[];
  current: StandaloneTrack | null;
  tempo: number;
  partyMode: boolean;
  updatedAt: number;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface PersistenceDeps {
  session?: StorageLike | null;
  local?: StorageLike | null;
  now?: () => number;
}

function getDefaultStorages(): { session: StorageLike | null; local: StorageLike | null } {
  try {
    return {
      session: typeof sessionStorage !== 'undefined' ? sessionStorage : null,
      local: typeof localStorage !== 'undefined' ? localStorage : null,
    };
  } catch {
    return { session: null, local: null };
  }
}

export function stripTrackBlobUrl(track: StandaloneTrack): StandaloneTrack {
  const { objectUrl: _unused, ...clean } = track;
  void _unused;
  return clean;
}

function sanitizeTrackList(tracks: unknown): StandaloneTrack[] {
  if (!Array.isArray(tracks)) return [];
  return tracks
    .filter((t): t is StandaloneTrack => Boolean(t && typeof t === 'object' && typeof (t as StandaloneTrack).id === 'string'))
    .map(stripTrackBlobUrl)
    .filter((t) => !(t.source === 'local' && !t.videoId));
}

function parseSnapshot(raw: string | null, currentTime: number): PersistedRoomSnapshot | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PersistedRoomSnapshot>;
    if (
      !parsed ||
      typeof parsed.roomCode !== 'string' ||
      parsed.roomCode.trim().length < 4 ||
      (parsed.role !== 'host' && parsed.role !== 'remote') ||
      typeof parsed.updatedAt !== 'number'
    ) {
      return null;
    }
    if (currentTime - parsed.updatedAt > ROOM_PERSIST_TTL_MS) {
      return null;
    }

    const rawCurrent =
      parsed.current && typeof parsed.current === 'object' && typeof parsed.current.id === 'string'
        ? stripTrackBlobUrl(parsed.current as StandaloneTrack)
        : null;
    const current = rawCurrent && !(rawCurrent.source === 'local' && !rawCurrent.videoId) ? rawCurrent : null;

    return {
      roomCode: parsed.roomCode.trim().toUpperCase(),
      role: parsed.role,
      queue: sanitizeTrackList(parsed.queue),
      current,
      tempo: typeof parsed.tempo === 'number' && Number.isFinite(parsed.tempo) ? parsed.tempo : 1,
      partyMode: Boolean(parsed.partyMode),
      updatedAt: parsed.updatedAt,
    };
  } catch {
    return null;
  }
}

export function savePersistedRoom(
  role: PersistedRoomRole,
  state: Pick<StandaloneState, 'roomCode' | 'queue' | 'current' | 'tempo' | 'partyMode'>,
  deps: PersistenceDeps = {},
): PersistedRoomSnapshot {
  const defaults = deps.session === undefined || deps.local === undefined ? getDefaultStorages() : null;
  const session = deps.session === undefined ? defaults?.session : deps.session;
  const local = deps.local === undefined ? defaults?.local : deps.local;
  const now = deps.now ?? Date.now;

  const rawCurrent = state.current ? stripTrackBlobUrl(state.current) : null;
  const safeCurrent =
    rawCurrent && !(rawCurrent.source === 'local' && !rawCurrent.videoId) ? rawCurrent : null;

  const snapshot: PersistedRoomSnapshot = {
    roomCode: state.roomCode.trim().toUpperCase(),
    role,
    queue: state.queue.map(stripTrackBlobUrl).filter((t) => !(t.source === 'local' && !t.videoId)),
    current: safeCurrent,
    tempo: state.tempo,
    partyMode: Boolean(state.partyMode),
    updatedAt: now(),
  };

  const payload = JSON.stringify(snapshot);
  try {
    session?.setItem(ROOM_SESSION_STORAGE_KEY, payload);
  } catch {
    // ignore storage quota errors
  }
  try {
    local?.setItem(ROOM_LOCAL_FALLBACK_KEY, payload);
  } catch {
    // ignore storage quota errors
  }
  return snapshot;
}

export function loadPersistedRoom(deps: PersistenceDeps = {}): PersistedRoomSnapshot | null {
  const defaults = deps.session === undefined || deps.local === undefined ? getDefaultStorages() : null;
  const session = deps.session === undefined ? defaults?.session : deps.session;
  const local = deps.local === undefined ? defaults?.local : deps.local;
  const now = deps.now ?? Date.now;
  const currentTime = now();

  try {
    const fromSession = parseSnapshot(session?.getItem(ROOM_SESSION_STORAGE_KEY) ?? null, currentTime);
    if (fromSession) return fromSession;
  } catch {
    // ignore
  }

  try {
    const fromLocal = parseSnapshot(local?.getItem(ROOM_LOCAL_FALLBACK_KEY) ?? null, currentTime);
    if (fromLocal) return fromLocal;
    // Clean up expired fallback if present
    if (local?.getItem(ROOM_LOCAL_FALLBACK_KEY)) {
      local.removeItem(ROOM_LOCAL_FALLBACK_KEY);
    }
  } catch {
    // ignore
  }
  return null;
}

export function clearPersistedRoom(deps: PersistenceDeps = {}): void {
  const defaults = deps.session === undefined || deps.local === undefined ? getDefaultStorages() : null;
  const session = deps.session === undefined ? defaults?.session : deps.session;
  const local = deps.local === undefined ? defaults?.local : deps.local;

  try {
    session?.removeItem(ROOM_SESSION_STORAGE_KEY);
  } catch {
    // ignore
  }
  try {
    local?.removeItem(ROOM_LOCAL_FALLBACK_KEY);
  } catch {
    // ignore
  }
}
