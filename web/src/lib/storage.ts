const KEYS = {
  sessionToken: 'himig_ktv_token',
  clientId: 'himig_ktv_client_id',
  singerName: 'himig_ktv_singer',
  isAdmin: 'himig_ktv_admin',
  isLocalhost: 'himig_ktv_localhost',
};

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
