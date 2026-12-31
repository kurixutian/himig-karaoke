const KEYS = {
  sessionToken: 'himig_ktv_token',
  clientId: 'himig_ktv_client_id',
  singerName: 'himig_ktv_singer',
  isAdmin: 'himig_ktv_admin',
  isLocalhost: 'himig_ktv_localhost',
  lastRoom: 'himig_last_room_v1',
  supportPrefs: 'himig_karaoke_support_v2',
};

const LEGACY_SUPPORT_MUTED_KEY = 'himig_karaoke_support_muted';
const LEGACY_SUPPORT_SONGS_KEY = 'himig_karaoke_songs_since_support';

export interface StoredSession {
  sessionToken: string;
  clientId: string;
  singerName: string;
  isAdmin: boolean;
  isLocalhost: boolean;
}

export function loadStoredSession(): StoredSession | null {
  try {
    const token = localStorage.getItem(KEYS.sessionToken);
    const clientId = localStorage.getItem(KEYS.clientId);
    if (!token || !clientId) return null;
    return {
      sessionToken: token,
      clientId,
      singerName: localStorage.getItem(KEYS.singerName) || 'Guest',
      isAdmin: localStorage.getItem(KEYS.isAdmin) === '1',
      isLocalhost: localStorage.getItem(KEYS.isLocalhost) === '1',
    };
  } catch {
    return null;
  }
}

export function saveStoredSession(session: StoredSession): void {
  try {
    localStorage.setItem(KEYS.sessionToken, session.sessionToken);
    localStorage.setItem(KEYS.clientId, session.clientId);
    localStorage.setItem(KEYS.singerName, session.singerName);
    localStorage.setItem(KEYS.isAdmin, session.isAdmin ? '1' : '0');
    localStorage.setItem(KEYS.isLocalhost, session.isLocalhost ? '1' : '0');
  } catch {
    // ignore storage quota/private mode errors
  }
}

export function clearStoredSession(): void {
  try {
    localStorage.removeItem(KEYS.sessionToken);
    localStorage.removeItem(KEYS.clientId);
    localStorage.removeItem(KEYS.isAdmin);
    localStorage.removeItem(KEYS.isLocalhost);
  } catch {
    // ignore
  }
}

export function loadSingerName(): string {
  try {
    return localStorage.getItem(KEYS.singerName) || '';
  } catch {
    return '';
  }
}

export function saveSingerName(name: string): void {
  try {
    localStorage.setItem(KEYS.singerName, name);
  } catch {
    // ignore
  }
}

export function loadLastRoomCode(): string {
  try {
    const raw = localStorage.getItem(KEYS.lastRoom);
    if (!raw) return '';
    const clean = raw.trim().toUpperCase();
    return clean.length >= 4 ? clean : '';
  } catch {
    return '';
  }
}

export function saveLastRoomCode(code: string): void {
  try {
    const clean = code.trim().toUpperCase();
    if (clean.length < 4) return;
    localStorage.setItem(KEYS.lastRoom, clean);
  } catch {
    // ignore
  }
}

export function clearLastRoomCode(): void {
  try {
    localStorage.removeItem(KEYS.lastRoom);
  } catch {
    // ignore
  }
}

export interface SupportPrefs {
  muted: boolean;
  songsSincePrompt: number;
}

function defaultSupportPrefs(): SupportPrefs {
  return { muted: false, songsSincePrompt: 0 };
}

function parseSongCount(raw: unknown): number {
  const num = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw) : NaN;
  return Number.isFinite(num) && num >= 0 ? Math.floor(num) : 0;
}

function writeSupportPrefs(prefs: SupportPrefs): void {
  try {
    localStorage.setItem(KEYS.supportPrefs, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export function loadSupportPrefs(): SupportPrefs {
  try {
    const rawV2 = localStorage.getItem(KEYS.supportPrefs);
    if (rawV2 !== null) {
      const parsed: unknown = JSON.parse(rawV2);
      if (!parsed || typeof parsed !== 'object') return defaultSupportPrefs();
      const obj = parsed as Record<string, unknown>;
      return {
        muted: obj.muted === true,
        songsSincePrompt: parseSongCount(obj.songsSincePrompt),
      };
    }

    const legacyMuted = localStorage.getItem(LEGACY_SUPPORT_MUTED_KEY);
    const legacyCount = localStorage.getItem(LEGACY_SUPPORT_SONGS_KEY);
    if (legacyMuted !== null || legacyCount !== null) {
      const migrated: SupportPrefs = {
        muted: legacyMuted === '1',
        songsSincePrompt: parseSongCount(legacyCount),
      };
      writeSupportPrefs(migrated);
      localStorage.removeItem(LEGACY_SUPPORT_MUTED_KEY);
      localStorage.removeItem(LEGACY_SUPPORT_SONGS_KEY);
      return migrated;
    }

    return defaultSupportPrefs();
  } catch {
    return defaultSupportPrefs();
  }
}

export function saveSupportMuted(): void {
  const next: SupportPrefs = { ...loadSupportPrefs(), muted: true };
  writeSupportPrefs(next);
}

export function incrementSupportSongCount(): number {
  const current = loadSupportPrefs();
  const nextCount = current.songsSincePrompt + 1;
  writeSupportPrefs({ ...current, songsSincePrompt: nextCount });
  return nextCount;
}
