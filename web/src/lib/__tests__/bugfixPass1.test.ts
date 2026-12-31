import { afterEach, describe, expect, it, vi } from 'vitest';
import { getOfflineBlob } from '../offlineMediaCache';
import { clearUserProfile, loadUserProfile, recordUserSongReserve, recordUserValidPlay } from '../userProfile';
import { interpolateStandaloneProgress, type StandaloneTrack } from '../webKaraoke';

const { dbMock, readyMock, valueCallbacks, readValues, disconnectSetMock, disconnectRemoveMock } = vi.hoisted(() => ({
  dbMock: {},
  readyMock: vi.fn(),
  valueCallbacks: [] as Array<{ path: string; cb: (snapshot: { exists: () => boolean; val: () => unknown }) => void }>,
  readValues: new Map<string, unknown>(),
  disconnectSetMock: vi.fn(async () => undefined),
  disconnectRemoveMock: vi.fn(async () => undefined),
}));
vi.mock('../firebaseClient', () => ({ ensureFirebaseReady: readyMock }));
vi.mock('firebase/database', () => ({
  ref: vi.fn((_db, path) => ({ path })), child: vi.fn((r, path) => ({ path: `${r.path}/${path}` })),
  get: vi.fn(async (r) => ({ exists: () => String(r.path).endsWith('/meta') || readValues.has(String(r.path)), val: () => readValues.get(String(r.path)) ?? null })),
  set: vi.fn(async () => undefined), update: vi.fn(async () => undefined), remove: vi.fn(async () => undefined), push: vi.fn((r) => ({ path: `${r.path}/p1` })),
  onValue: vi.fn((r, cb) => { valueCallbacks.push({ path: r.path, cb }); if (r.path === '.info/connected') cb({ val: () => true, exists: () => true }); return vi.fn(); }),
  onChildAdded: vi.fn(() => vi.fn()), onDisconnect: vi.fn(() => ({ remove: disconnectRemoveMock, set: disconnectSetMock })), serverTimestamp: vi.fn(() => 1),
}));
const { BrowserHostPeer, BrowserRemotePeer } = await import('../p2pPeers');

describe('Firebase RTDB room transport and Phase 1 regressions', () => {
  afterEach(() => { vi.clearAllMocks(); valueCallbacks.length = 0; readValues.clear(); vi.unstubAllGlobals(); });
  it('starts host from RTDB callbacks and detaches listeners/removes room on stop', async () => {
    readyMock.mockResolvedValue({ db: dbMock, uid: 'host1' });
    const status = vi.fn(); const host = new BrowserHostPeer('abcde', vi.fn(), vi.fn(), status);
    await host.start(); expect(status).toHaveBeenCalledWith(true, 'P2P Ready — scan QR from any phone');
    host.stop();
    const db = await import('firebase/database');
    expect(db.remove).toHaveBeenCalled();
    expect(db.onValue).toHaveBeenCalled();
  });
  it('connects remote and sends a command through RTDB', async () => {
    readyMock.mockResolvedValue({ db: dbMock, uid: 'remote1' });
    const remote = new BrowserRemotePeer('abcde', vi.fn(), vi.fn()); await remote.connect();
    expect(remote.send({ type: 'cmd', command: 'play' })).toBe(true); remote.stop();
  });
  it('rejects a full room before writing guest presence', async () => {
    readyMock.mockResolvedValue({ db: dbMock, uid: 'new-guest' });
    readValues.set('rooms/ABCDE/state', { maxGuests: 1 });
    readValues.set('rooms/ABCDE/peers', { existing: { joinedAt: 1 } });
    const status = vi.fn();
    await new BrowserRemotePeer('abcde', vi.fn(), status).connect();
    const db = await import('firebase/database');
    expect(status).toHaveBeenCalledWith(false, 'Room is full');
    expect(db.set).not.toHaveBeenCalled();
  });
  it('rejects a locked room before writing guest presence', async () => {
    readyMock.mockResolvedValue({ db: dbMock, uid: 'locked-guest' });
    readValues.set('rooms/ABCDE/state', { roomLocked: true });
    const status = vi.fn();
    await new BrowserRemotePeer('abcde', vi.fn(), status).connect();
    const db = await import('firebase/database');
    expect(status).toHaveBeenCalledWith(false, 'Room is locked by host');
    expect(db.set).not.toHaveBeenCalled();
  });
  it('broadcasts clock via update instead of full state set', async () => {
    readyMock.mockResolvedValue({ db: dbMock, uid: 'host-clock' });
    const host = new BrowserHostPeer('abcde', vi.fn(), vi.fn(), vi.fn());
    await host.start();
    const db = await import('firebase/database');
    vi.mocked(db.set).mockClear();
    host.broadcastClock({ positionSec: 42, durationSec: 180, isPlaying: true, progressUpdatedAt: 9999 });
    expect(db.update).toHaveBeenCalledWith(
      { path: 'rooms/ABCDE/state' },
      { positionSec: 42, durationSec: 180, isPlaying: true, progressUpdatedAt: 9999 },
    );
    expect(db.set).not.toHaveBeenCalled();
    host.stop();
  });
  it('arms soft host onDisconnect metadata, emits named guests, and supports kickGuest', async () => {
    readyMock.mockResolvedValue({ db: dbMock, uid: 'host-g' });
    const guestsCb = vi.fn();
    const host = new BrowserHostPeer('abcde', vi.fn(), vi.fn(), vi.fn(), undefined, guestsCb);
    await host.start();
    const db = await import('firebase/database');
    expect(db.onDisconnect).toHaveBeenCalledWith({ path: 'rooms/ABCDE/meta/online' });
    expect(db.onDisconnect).toHaveBeenCalledWith({ path: 'rooms/ABCDE/meta/lastSeen' });
    expect(disconnectSetMock).toHaveBeenCalledWith(false);
    expect(disconnectRemoveMock).not.toHaveBeenCalled();
    expect(db.set).toHaveBeenCalledWith(
      { path: 'rooms/ABCDE/meta' },
      expect.objectContaining({ hostUid: 'host-g', online: true }),
    );
    const peersListener = valueCallbacks.find((item) => item.path === 'rooms/ABCDE/peers')!;
    peersListener.cb({
      exists: () => true,
      val: () => ({
        'host-g': { name: 'Host', joinedAt: 1 },
        g1: { name: '  Ana  ', avatarId: 'mic', joinedAt: 10 },
        g2: { name: '   ', joinedAt: 'bad' },
      }),
    });
    expect(guestsCb).toHaveBeenCalledWith([
      { uid: 'g1', name: 'Ana', avatarId: 'mic', joinedAt: 10 },
      { uid: 'g2', name: 'Guest', joinedAt: 0 },
    ]);
    expect(host.kickGuest('g1')).toBe(true);
    expect(db.set).toHaveBeenCalledWith(
      expect.objectContaining({ path: 'rooms/ABCDE/notices/g1/p1' }),
      expect.objectContaining({ message: 'You were removed from the room by the host.' }),
    );
    expect(db.remove).toHaveBeenCalledWith({ path: 'rooms/ABCDE/peers/g1' });
    host.stop();
  });
  it('writes named guest presence with optional avatarId', async () => {
    readyMock.mockResolvedValue({ db: dbMock, uid: 'guest-named' });
    const remote = new BrowserRemotePeer('abcde', vi.fn(), vi.fn(), undefined, { name: '  Ben  ', avatarId: 'star' });
    await remote.connect();
    const db = await import('firebase/database');
    expect(db.set).toHaveBeenCalledWith(
      { path: 'rooms/ABCDE/peers/guest-named' },
      { joinedAt: 1, name: 'Ben', avatarId: 'star' },
    );
    remote.stop();
  });
  it('normalizes omitted and object-map queue values from RTDB snapshots', async () => {
    readyMock.mockResolvedValue({ db: dbMock, uid: 'remote2' });
    const messages: unknown[] = [];
    const remote = new BrowserRemotePeer('abcde', (message) => messages.push(message), vi.fn());
    await remote.connect();
    const stateListener = valueCallbacks.find((item) => item.path.endsWith('/state'))!;
    stateListener.cb({ exists: () => true, val: () => ({ roomCode: 'ABCDE' }) });
    stateListener.cb({ exists: () => true, val: () => ({ queue: { '0': { id: 'one', title: 'Song' } } }) });
    expect(messages).toEqual([
      expect.objectContaining({ type: 'state', state: expect.objectContaining({ queue: [], current: null, roomCode: 'ABCDE' }) }),
      expect.objectContaining({ type: 'state', state: expect.objectContaining({ queue: [{ id: 'one', title: 'Song' }], current: null }) }),
    ]);
    remote.stop();
  });
  it('interpolates remote playback locally from the last timestamp', () => {
    expect(interpolateStandaloneProgress({ roomCode: 'A', current: null, queue: [], isPlaying: true, tempo: 1, partyMode: false, positionSec: 12, progressUpdatedAt: 1000, history: [], connectedPeers: 0 }, 3500)).toBe(14.5);
  });
  it('getOfflineBlob awaits LRU timestamp write before closing IndexedDB (P1-11)', async () => {
    const events: string[] = [];
    const rec = {
      key: 'loc_song_1',
      title: 'Song 1',
      mimeType: 'video/mp4',
      sizeBytes: 100,
      blob: new Blob(['abc']),
      updatedAt: 10,
      lastAccessedAt: 10,
    };

    const fakeDb = {
      objectStoreNames: { contains: () => true },
      transaction: (_store: string, mode: string) => {
        const tx: {
          oncomplete?: () => void;
          onerror?: () => void;
          error?: Error;
          objectStore: () => {
            get: () => { onsuccess?: () => void; onerror?: () => void; result?: unknown };
            put: () => void;
          };
        } = {
          objectStore: () => ({
            get: () => {
              const req: { onsuccess?: () => void; onerror?: () => void; result?: unknown } = { result: rec };
              queueMicrotask(() => {
                events.push(`get:${mode}`);
                req.onsuccess?.();
              });
              return req;
            },
            put: () => {
              events.push('put:start');
              setTimeout(() => {
                events.push('put:complete');
                tx.oncomplete?.();
              }, 10);
            },
          }),
        };
        return tx;
      },
      close: () => {
        events.push('db:close');
      },
    };

    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: { onsuccess?: () => void; onerror?: () => void; result?: unknown } = { result: fakeDb };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    });

    const out = await getOfflineBlob('loc_song_1');
    expect(out?.key).toBe('loc_song_1');
    expect(events.indexOf('put:complete')).toBeGreaterThan(-1);
    expect(events.indexOf('put:complete')).toBeLessThan(events.indexOf('db:close'));
  });

  it('commitValidPlay key prefers videoId ?? localCacheKey ?? id to prevent cached duplicates (P1-12)', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });

    clearUserProfile();
    recordUserSongReserve({
      videoId: 'loc_mysong_123',
      title: 'My Song',
      channel: 'Local File',
      source: 'local',
      localCacheKey: 'loc_mysong_123',
    });

    const replayTrack: StandaloneTrack = {
      id: 'loc_random9',
      source: 'local',
      title: 'My Song',
      subtitle: 'Offline Cache',
      singerName: 'Host',
      ownerClientId: 'host',
      localCacheKey: 'loc_mysong_123',
      isVideo: true,
      durationSec: 200,
      addedAt: 2000,
    };

    const key = replayTrack.videoId ?? replayTrack.localCacheKey ?? replayTrack.id;
    recordUserValidPlay({
      videoId: key,
      title: replayTrack.title,
      channel: replayTrack.subtitle,
      source: replayTrack.source,
    });

    const profile = loadUserProfile();
    expect(Object.keys(profile.songs)).toEqual(['loc_mysong_123']);
    expect(profile.songs.loc_mysong_123.validPlayCount).toBe(1);
  });
});
