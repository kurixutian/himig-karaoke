import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BrowserRemotePeer,
  P2P_ICE_SERVERS,
  REMOTE_HANDSHAKE_TIMEOUT_MS,
  REMOTE_ICE_DISCONNECT_GRACE_MS,
  REMOTE_RECONNECT_DELAYS_MS,
  loadPeerCtor,
  resetPeerCtorCache,
} from '../p2pPeers';
import { getOfflineBlob } from '../offlineMediaCache';
import { loadUserProfile, recordUserSongReserve, recordUserValidPlay, clearUserProfile } from '../userProfile';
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

describe('Bugfix Pass 1 regressions', () => {
  beforeEach(() => {
    resetPeerCtorCache();
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('loadPeerCtor clears rejected cache so a subsequent retry succeeds (P1-1)', async () => {
    let calls = 0;
    const FakePeer = class {};
    const importer = async () => {
      calls += 1;
      if (calls === 1) throw new Error('chunk fetch failed');
      return { default: FakePeer as unknown as Awaited<ReturnType<typeof loadPeerCtor>> };
    };

    await expect(loadPeerCtor(importer)).rejects.toThrow('chunk fetch failed');
    const resolved = await loadPeerCtor(importer);
    expect(resolved).toBe(FakePeer);
    expect(calls).toBe(2);
  });

  it('BrowserRemotePeer times out stalled handshake, reports ICE failure, and retries on online (P0-3)', async () => {
    vi.useFakeTimers();
    const statuses: Array<{ ok: boolean; status: string }> = [];
    const createdPeers: Array<{ peer: FakeEmitter & { destroyed: boolean; destroy: () => void }; conn: FakeEmitter & { open: boolean; close: () => void } }> = [];
    const winHandlers = new Map<string, Array<() => void>>();

    vi.stubGlobal('window', {
      addEventListener: (ev: string, fn: () => void) => {
        const list = winHandlers.get(ev) ?? [];
        list.push(fn);
        winHandlers.set(ev, list);
      },
      removeEventListener: (ev: string, fn: () => void) => {
        winHandlers.set(ev, (winHandlers.get(ev) ?? []).filter((f) => f !== fn));
      },
    });

    class MockPeer extends FakeEmitter {
      destroyed = false;
      conn = Object.assign(new FakeEmitter(), {
        open: false,
        close: vi.fn(),
        send: vi.fn(),
      });
      constructor() {
        super();
        createdPeers.push({ peer: this, conn: this.conn });
        queueMicrotask(() => this.emit('open', `peer_${createdPeers.length}`));
      }
      connect() {
        return this.conn;
      }
      destroy() {
        this.destroyed = true;
      }
    }

    await loadPeerCtor(async () => ({ default: MockPeer as unknown as Awaited<ReturnType<typeof loadPeerCtor>> }));

    const remote = new BrowserRemotePeer('K7M2P', () => undefined, (ok, status) => {
      statuses.push({ ok, status });
    });

    remote.connect();
    await Promise.resolve();
    await Promise.resolve();
    expect(createdPeers).toHaveLength(1);

    // Stall handshake past timeout => closes connection and schedules retry
    vi.advanceTimersByTime(REMOTE_HANDSHAKE_TIMEOUT_MS);
    expect(createdPeers[0].conn.close).toHaveBeenCalledTimes(1);
    expect(statuses[statuses.length - 1]).toEqual({ ok: false, status: 'Reconnecting...' });

    // Exhaust remaining retries with ICE failure
    for (const delay of REMOTE_RECONNECT_DELAYS_MS) {
      vi.advanceTimersByTime(delay);
      await Promise.resolve();
      await Promise.resolve();
      const latest = createdPeers[createdPeers.length - 1];
      latest.conn.emit('iceStateChanged', 'failed');
    }
    expect(statuses[statuses.length - 1]).toEqual({
      ok: false,
      status: 'Network blocked WebRTC (check same Wi-Fi / VPN)',
    });

    // Regaining connectivity resets retryCount and starts a new attempt
    const beforeOnline = createdPeers.length;
    for (const fn of winHandlers.get('online') ?? []) fn();
    await Promise.resolve();
    await Promise.resolve();
    expect(createdPeers.length).toBe(beforeOnline + 1);

    remote.stop();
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

  it('P2P_ICE_SERVERS includes Google, Twilio, and Cloudflare STUN servers', () => {
    const urls = P2P_ICE_SERVERS.map((s) => s.urls);
    expect(urls).toContain('stun:stun.l.google.com:19302');
    expect(urls).toContain('stun:stun2.l.google.com:19302');
    expect(urls).toContain('stun:global.stun.twilio.com:3478');
    expect(urls).toContain('stun:stun.cloudflare.com:3478');
  });

  it('does not prematurely kill handshake on transient ICE checking/disconnected and avoids recursive cleanupPeer retries', async () => {
    vi.useFakeTimers();
    const statuses: Array<{ ok: boolean; status: string }> = [];
    const diags: string[] = [];
    let peerCount = 0;
    let activeConn: (FakeEmitter & { open: boolean; close: ReturnType<typeof vi.fn> }) | null = null;

    class MockPeer extends FakeEmitter {
      destroyed = false;
      constructor() {
        super();
        peerCount += 1;
        queueMicrotask(() => this.emit('open', `p_${peerCount}`));
      }
      connect() {
        const conn = Object.assign(new FakeEmitter(), {
          open: false,
          close: vi.fn(() => {
            // Simulate PeerJS synchronously firing close during cleanupPeer()
            conn.emit('close');
          }),
          send: vi.fn(),
        });
        activeConn = conn;
        return conn;
      }
      destroy() {
        this.destroyed = true;
        this.emit('disconnected');
      }
    }

    await loadPeerCtor(async () => ({ default: MockPeer as unknown as Awaited<ReturnType<typeof loadPeerCtor>> }));

    const remote = new BrowserRemotePeer(
      'FSHEF',
      () => undefined,
      (ok, status) => statuses.push({ ok, status }),
      undefined,
      (summary) => diags.push(summary),
    );
    remote.connect();
    await Promise.resolve();
    await Promise.resolve();
    expect(peerCount).toBe(1);

    // Transient checking & disconnected should NOT trigger immediate retry
    activeConn!.emit('iceStateChanged', 'checking');
    activeConn!.emit('iceStateChanged', 'disconnected');
    vi.advanceTimersByTime(REMOTE_ICE_DISCONNECT_GRACE_MS - 500);
    expect(activeConn!.close).not.toHaveBeenCalled();

    // Recovering to connected cancels grace timer
    activeConn!.emit('iceStateChanged', 'connected');
    activeConn!.open = true;
    activeConn!.emit('open');
    vi.advanceTimersByTime(REMOTE_ICE_DISCONNECT_GRACE_MS + 1000);
    expect(peerCount).toBe(1);
    expect(statuses[statuses.length - 1]).toEqual({ ok: true, status: 'Connected' });

    // Stopping cleanly must NOT trigger recursive scheduleRetry() even when close() emits 'close'
    remote.stop();
    vi.advanceTimersByTime(10_000);
    expect(peerCount).toBe(1);
    expect(diags.some((d) => d.includes('ICE: connected'))).toBe(true);
  });

  it('surfaces explicit peer-unavailable diagnostic message instead of generic Reconnecting', async () => {
    vi.useFakeTimers();
    const statuses: Array<{ ok: boolean; status: string }> = [];
    const diags: string[] = [];
    const peers: Array<FakeEmitter> = [];

    class MockPeer extends FakeEmitter {
      destroyed = false;
      constructor() {
        super();
        peers.push(this);
        queueMicrotask(() => this.emit('error', { type: 'peer-unavailable', message: 'Could not connect to peer' }));
      }
      connect() {
        return Object.assign(new FakeEmitter(), { open: false, close: vi.fn(), send: vi.fn() });
      }
      destroy() {
        this.destroyed = true;
      }
    }

    await loadPeerCtor(async () => ({ default: MockPeer as unknown as Awaited<ReturnType<typeof loadPeerCtor>> }));
    const remote = new BrowserRemotePeer(
      'FSHEF',
      () => undefined,
      (ok, status) => statuses.push({ ok, status }),
      undefined,
      (summary) => diags.push(summary),
    );
    remote.connect();
    await Promise.resolve();
    await Promise.resolve();
    expect(statuses[statuses.length - 1]).toEqual({ ok: false, status: 'Host not found (FSHEF)' });
    expect(diags[diags.length - 1]).toContain('peer-unavailable');

    for (const delay of REMOTE_RECONNECT_DELAYS_MS) {
      vi.advanceTimersByTime(delay);
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(statuses[statuses.length - 1]).toEqual({
      ok: false,
      status: 'Room FSHEF not found on signaling server',
    });
    remote.stop();
  });
});
