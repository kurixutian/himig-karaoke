import { describe, expect, it } from 'vitest';
import {
  ROOM_PERSIST_TTL_MS,
  clearPersistedRoom,
  loadPersistedRoom,
  savePersistedRoom,
  type StorageLike,
} from '../roomPersistence';
import type { StandaloneTrack } from '../webKaraoke';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

const ytTrack: StandaloneTrack = {
  id: 'q_1',
  source: 'youtube',
  title: 'Test Karaoke',
  subtitle: 'Sing King',
  singerName: 'Ana',
  ownerClientId: 'host',
  videoId: 'abcdefghijk',
  isVideo: true,
  durationSec: 180,
  addedAt: 1000,
};

const blobTrack: StandaloneTrack = {
  id: 'loc_1',
  source: 'local',
  title: 'Local MP4',
  subtitle: 'Local File',
  singerName: 'Ana',
  ownerClientId: 'host',
  objectUrl: 'blob:https://example.com/1234',
  isVideo: true,
  durationSec: null,
  addedAt: 1000,
};

describe('roomPersistence', () => {
  it('saves, loads, strips blob URLs, and omits ephemeral local tracks', () => {
    const session = createMemoryStorage();
    const local = createMemoryStorage();
    const deps = { session, local, now: () => 10_000 };

    savePersistedRoom(
      'host',
      {
        roomCode: 'k7m2p',
        current: blobTrack,
        queue: [ytTrack, blobTrack],
        tempo: 1.25,
        partyMode: true,
      },
      deps,
    );

    const loaded = loadPersistedRoom(deps);
    expect(loaded).not.toBeNull();
    expect(loaded?.roomCode).toBe('K7M2P');
    expect(loaded?.role).toBe('host');
    expect(loaded?.current).toBeNull();
    expect(loaded?.queue).toHaveLength(1);
    expect(loaded?.queue[0].videoId).toBe('abcdefghijk');
    expect(loaded?.queue[0].objectUrl).toBeUndefined();
    expect(loaded?.tempo).toBe(1.25);
    expect(loaded?.partyMode).toBe(true);
  });

  it('falls back to localStorage and expires after 6h TTL', () => {
    const session = createMemoryStorage();
    const local = createMemoryStorage();

    savePersistedRoom(
      'remote',
      { roomCode: 'AB23C', current: ytTrack, queue: [], tempo: 1, partyMode: false },
      { session, local, now: () => 1000 },
    );

    // Simulate reopened mobile tab (empty sessionStorage, intact localStorage)
    const freshSession = createMemoryStorage();
    const restored = loadPersistedRoom({
      session: freshSession,
      local,
      now: () => 1000 + ROOM_PERSIST_TTL_MS - 100,
    });
    expect(restored?.roomCode).toBe('AB23C');
    expect(restored?.current?.videoId).toBe('abcdefghijk');

    const expired = loadPersistedRoom({
      session: freshSession,
      local,
      now: () => 1000 + ROOM_PERSIST_TTL_MS + 1,
    });
    expect(expired).toBeNull();
  });

  it('clears persisted room across both storages', () => {
    const session = createMemoryStorage();
    const local = createMemoryStorage();
    const deps = { session, local, now: () => 1000 };

    savePersistedRoom(
      'host',
      { roomCode: 'ZX98W', current: null, queue: [ytTrack], tempo: 1, partyMode: false },
      deps,
    );
    clearPersistedRoom(deps);
    expect(loadPersistedRoom(deps)).toBeNull();
  });
});
