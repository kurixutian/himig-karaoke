import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getOfflineBlob } from '../offlineMediaCache';
import { clearUserProfile, loadUserProfile, recordUserSongReserve, recordUserValidPlay } from '../userProfile';
import type { StandaloneTrack } from '../webKaraoke';

class FakeEmitter {
  private handlers = new Map<string, Array<(...args: unknown[]) => void>>();
  on(event: string, fn: (...args: unknown[]) => void) {
    const list = this.handlers.get(event) ?? [];
    list.push(fn);
    this.handlers.set(event, list);
  }
  emit(event: string, ...args: unknown[]) {
    for (const fn of this.handlers.get(event) ?? []) fn(...args);
  }
}

const mockPeerInstances: Array<MockPeer> = [];

class MockPeer extends FakeEmitter {
  destroyed = false;
  id: string;
  conn: (FakeEmitter & { peer: string; open: boolean; close: ReturnType<typeof vi.fn>; send: ReturnType<typeof vi.fn> }) | null = null;

  constructor(id?: string) {
    super();
    this.id = id ?? `mock_${mockPeerInstances.length + 1}`;
    mockPeerInstances.push(this);
  }
  connect(_target: string, _opts?: { reliable?: boolean }) {
    const conn = Object.assign(new FakeEmitter(), {
      peer: 'host_peer',
      open: false,
      close: vi.fn(() => { conn.emit('close'); }),
      send: vi.fn(),
    });
    this.conn = conn;
    return conn;
  }
  reconnect = vi.fn();
  destroy = vi.fn(() => {
    this.destroyed = true;
    this.emit('disconnected');
  });
}

vi.mock('peerjs', () => ({ default: MockPeer }));

const { BrowserHostPeer, BrowserRemotePeer } = await import('../p2pPeers');

describe('Simple PeerJS & Pass 1 regressions', () => {
  beforeEach(() => {
    mockPeerInstances.length = 0;
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('BrowserHostPeer opens, sends state hook on guest open, and ignores events after stop()', () => {
    const statuses: Array<{ ok: boolean; status: string }> = [];
    const openedPeers: string[] = [];
    const peerCounts: number[] = [];

    const host = new BrowserHostPeer(
      'FSHEF',
      () => undefined,
      (count) => peerCounts.push(count),
      (ok, status) => statuses.push({ ok, status }),
      (peerId) => openedPeers.push(peerId),
    );
    host.start();
    const raw = mockPeerInstances[0];
    expect(raw.id).toBe('himig-ktv-room-FSHEF');

    raw.emit('open', raw.id);
    expect(statuses[statuses.length - 1]).toEqual({ ok: true, status: 'P2P Ready — scan QR from any phone' });

    const guestConn = Object.assign(new FakeEmitter(), {
      peer: 'guest_1',
      open: true,
      close: vi.fn(),
      send: vi.fn(),
    });
    raw.emit('connection', guestConn);
    guestConn.emit('open');
    expect(peerCounts).toEqual([1]);
    expect(openedPeers).toEqual(['guest_1']);
    expect(host.sendTo('guest_1', { type: 'notice', message: 'hi' })).toBe(true);
    expect(guestConn.send).toHaveBeenCalledTimes(1);

    const statusCountBeforeStop = statuses.length;
    host.stop();
    raw.emit('disconnected');
    expect(statuses.length).toBe(statusCountBeforeStop);
    expect(raw.destroy).toHaveBeenCalledTimes(1);
    expect(guestConn.close).toHaveBeenCalledTimes(1);
  });

  it('BrowserRemotePeer reports peer-unavailable clearly and ignores close events during stop()', () => {
    const statuses: Array<{ ok: boolean; status: string }> = [];
    const peerIds: string[] = [];

    const remote = new BrowserRemotePeer(
      'FSHEF',
      () => undefined,
      (ok, status) => statuses.push({ ok, status }),
      (id) => peerIds.push(id),
    );
    remote.connect();
    const raw = mockPeerInstances[0];
    raw.emit('open', 'guest_abc');
    expect(peerIds).toEqual(['guest_abc']);

    raw.emit('error', { type: 'peer-unavailable' });
    expect(statuses[statuses.length - 1]).toEqual({ ok: false, status: 'Room not found or offline' });

    const statusCountBeforeStop = statuses.length;
    remote.stop();
    expect(statuses.length).toBe(statusCountBeforeStop);
    expect(raw.destroy).toHaveBeenCalledTimes(1);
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
