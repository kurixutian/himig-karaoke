import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PROFILE_STORAGE_KEY_V1,
  PROFILE_STORAGE_KEY_V2,
  INSIGHTS_STORAGE_KEY_V1,
  computeUserInsights,
  getCachedTracks,
  getRecommendationSeeds,
  loadUserProfile,
  recordUserSongReserve,
  recordUserValidPlay,
  saveRecommendationCache,
  toggleUserPinnedCache,
  clearUserProfile,
  mergeUserInsightsImport,
} from '../userProfile';
import {
  clearLastRoomCode,
  incrementSupportSongCount,
  loadLastRoomCode,
  loadSupportPrefs,
  saveLastRoomCode,
  saveSupportMuted,
} from '../storage';

function installMemoryLocalStorage() {
  const map = new Map<string, string>();
  const mock = {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
  vi.stubGlobal('localStorage', mock);
  return mock;
}

const sampleTrack = {
  videoId: 'abcdefghijk',
  title: 'Dahil Ikaw Karaoke',
  channel: 'Atomic Karaoke',
  thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
  durationSec: 240,
};

describe('userProfile v2 migration & 3x-play cache', () => {
  it('migrates v2 insights once and treats the dedicated key as primary', () => {
    const storage = installMemoryLocalStorage();
    storage.setItem(PROFILE_STORAGE_KEY_V2, JSON.stringify({ version: 2, songs: { abcdefghijk: { videoId: 'abcdefghijk', title: 'Old song', validPlayCount: 4 } } }));
    expect(loadUserProfile().songs.abcdefghijk.validPlayCount).toBe(4);
    expect(JSON.parse(storage.getItem(INSIGHTS_STORAGE_KEY_V1)!).version).toBe(1);
    storage.setItem(PROFILE_STORAGE_KEY_V2, JSON.stringify({ version: 2, songs: {} }));
    expect(loadUserProfile().songs.abcdefghijk.validPlayCount).toBe(4);
  });
  it('validates favorites, preserves local pinnedCache on merge, supports replace, and clears insights key', () => {
    const base = loadUserProfile();
    base.songs.song = { videoId: 'song', title: 'Song', channel: 'A', thumbnailUrl: '', durationSec: 100, source: 'youtube', validPlayCount: 4, reserveCount: 3, pinnedCache: true, cachedAt: 999, localCacheKey: 'loc_1', lastPlayedAt: 4 };
    expect(mergeUserInsightsImport({ version: 9, songs: {} }, base)).toBeNull();
    const merged = mergeUserInsightsImport({
      version: 1,
      songs: { song: { videoId: 'song', title: 'Song', validPlayCount: 1, pinnedCache: false, cachedAt: null }, another: { videoId: 'another', title: 'Another' } },
      favorites: { bad: { foo: 'bar' }, good1234567: { videoId: 'good1234567', title: 'Valid Fav', channel: 'Ch' } },
      searches: [],
    }, base, 'merge');
    expect(merged?.songs.song.validPlayCount).toBe(4);
    expect(merged?.songs.song.pinnedCache).toBe(true);
    expect(merged?.songs.song.cachedAt).toBe(999);
    expect(merged?.songs.song.localCacheKey).toBe('loc_1');
    expect(merged?.songs.another.title).toBe('Another');
    expect(Object.keys(merged?.favorites ?? {})).toEqual(['good1234567']);

    const replaced = mergeUserInsightsImport({
      version: 1,
      songs: { only: { videoId: 'only', title: 'Only Song', validPlayCount: 2 } },
      favorites: {},
      searches: [],
    }, base, 'replace');
    expect(Object.keys(replaced?.songs ?? {})).toEqual(['only']);

    localStorage.setItem(INSIGHTS_STORAGE_KEY_V1, JSON.stringify({ version: 1, songs: {} }));
    clearUserProfile();
    expect(localStorage.getItem(INSIGHTS_STORAGE_KEY_V1)).toBeNull();
  });
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('migrates v1 profile to v2 preserving favorites, songs, searches, and cleans legacy onboarding key', () => {
    localStorage.setItem('himig_ktv_onboarded_v1', '1');
    localStorage.setItem(
      PROFILE_STORAGE_KEY_V1,
      JSON.stringify({
        version: 1,
        songs: {
          old_1: {
            videoId: 'old_1',
            title: 'Legacy Song',
            channel: 'Old Channel',
            thumbnailUrl: 'https://example.com/thumb.jpg',
            durationSec: 200,
            playCount: 4,
            lastPlayedAt: 12345,
          },
        },
        favorites: {
          old_1: {
            id: 'yt_old_1',
            videoId: 'old_1',
            source: 'youtube',
            title: 'Legacy Song',
            channel: 'Old Channel',
            durationSec: 200,
            thumbnailUrl: 'https://example.com/thumb.jpg',
          },
        },
        searches: [{ query: 'OPM', count: 2, lastSearchedAt: 12345 }],
        recentPlays: [],
        recCache: {
          seedQuery: 'OPM karaoke',
          fetchedAt: 12345,
          items: [
            {
              id: 'yt_rec_leak',
              videoId: 'rec_leak',
              source: 'youtube',
              title: 'Feed Rec Item',
              channel: 'Feed',
              durationSec: 180,
              thumbnailUrl: 'https://example.com/rec.jpg',
            },
          ],
        },
      }),
    );

    const migrated = loadUserProfile();
    expect(migrated.version).toBe(2);
    expect(localStorage.getItem('himig_ktv_onboarded_v1')).toBeNull();
    expect(localStorage.getItem(PROFILE_STORAGE_KEY_V2)).not.toBeNull();
    expect(migrated.songs.old_1.validPlayCount).toBe(4);
    expect(migrated.songs.old_1.reserveCount).toBe(4);
    expect(migrated.songs.old_1.cachedAt).toBe(12345);
    expect(migrated.favorites.old_1.title).toBe('Legacy Song');
    expect(migrated.searches[0].query).toBe('OPM');

    // Feed recCache must NEVER appear inside Cached tracks
    expect(getCachedTracks(migrated).map((s) => s.videoId)).toEqual(['old_1']);
  });

  it('does not count reserves toward insights or cache, and auto-caches on 3rd valid play', () => {
    const afterReserve = recordUserSongReserve(sampleTrack);
    expect(computeUserInsights(afterReserve).totalPlays).toBe(0);
    expect(computeUserInsights(afterReserve).uniqueTracks).toBe(0);
    expect(getCachedTracks(afterReserve)).toHaveLength(0);

    // Recommendation cache still never leaks into Cached
    saveRecommendationCache('opm karaoke', [
      { id: 'yt_zzz', videoId: 'zzz12345678', source: 'youtube', title: 'Rec', channel: 'Ch', durationSec: 180, thumbnailUrl: '' },
    ]);

    const p1 = recordUserValidPlay(sampleTrack);
    expect(p1.newlyCached).toBe(false);
    expect(getCachedTracks(p1.profile)).toHaveLength(0);

    const p2 = recordUserValidPlay(sampleTrack);
    expect(p2.newlyCached).toBe(false);
    expect(getCachedTracks(p2.profile)).toHaveLength(0);

    const p3 = recordUserValidPlay(sampleTrack);
    expect(p3.newlyCached).toBe(true);
    expect(getCachedTracks(p3.profile).map((s) => s.videoId)).toEqual(['abcdefghijk']);
    expect(computeUserInsights(p3.profile).totalPlays).toBe(3);
  });

  it('supports manual pin/unpin before reaching 3 valid plays', () => {
    const pinned = toggleUserPinnedCache(sampleTrack);
    expect(getCachedTracks(pinned).map((s) => s.videoId)).toEqual(['abcdefghijk']);
    expect(pinned.songs.abcdefghijk.pinnedCache).toBe(true);

    const unpinned = toggleUserPinnedCache(sampleTrack);
    expect(getCachedTracks(unpinned)).toHaveLength(0);
    expect(unpinned.songs.abcdefghijk.pinnedCache).toBe(false);
  });

  it('blends transient room now-playing vibe without persisting it to personal history', () => {
    const profile = loadUserProfile();
    const seeds = getRecommendationSeeds(profile, 3, 'Air Supply Making Love (Karaoke HD)');
    expect(seeds).toHaveLength(3);
    expect(seeds[0].toLowerCase()).toContain('air supply making');
    expect(new Set(seeds.map((s) => s.toLowerCase())).size).toBe(3);
    expect(Object.keys(loadUserProfile().songs)).toHaveLength(0);
    expect(loadUserProfile().searches).toHaveLength(0);

    // On refresh, excluded seeds are rotated out in favor of fresh ones.
    const refreshed = getRecommendationSeeds(profile, 3, 'Air Supply Making Love (Karaoke HD)', { excludeSeeds: seeds });
    expect(refreshed).toHaveLength(3);
    expect(refreshed.some((s) => !seeds.includes(s))).toBe(true);
  });

  it('persists normalized last room code and ignores values shorter than 4 chars', () => {
    expect(loadLastRoomCode()).toBe('');

    saveLastRoomCode('  ab ');
    expect(localStorage.getItem('himig_last_room_v1')).toBeNull();
    expect(loadLastRoomCode()).toBe('');

    saveLastRoomCode('  a1b2c  ');
    expect(localStorage.getItem('himig_last_room_v1')).toBe('A1B2C');
    expect(loadLastRoomCode()).toBe('A1B2C');

    saveLastRoomCode('xyz');
    expect(loadLastRoomCode()).toBe('A1B2C');

    clearLastRoomCode();
    expect(loadLastRoomCode()).toBe('');
    expect(localStorage.getItem('himig_last_room_v1')).toBeNull();
  });

  it('migrates legacy unversioned support keys once to himig_karaoke_support_v2 and removes them', () => {
    localStorage.setItem('himig_karaoke_support_muted', '1');
    localStorage.setItem('himig_karaoke_songs_since_support', '7');

    expect(loadSupportPrefs()).toEqual({ muted: true, songsSincePrompt: 7 });
    expect(JSON.parse(localStorage.getItem('himig_karaoke_support_v2')!)).toEqual({ muted: true, songsSincePrompt: 7 });
    expect(localStorage.getItem('himig_karaoke_support_muted')).toBeNull();
    expect(localStorage.getItem('himig_karaoke_songs_since_support')).toBeNull();

    // Subsequent legacy writes must not override v2.
    localStorage.setItem('himig_karaoke_support_muted', '0');
    localStorage.setItem('himig_karaoke_songs_since_support', '99');
    expect(loadSupportPrefs()).toEqual({ muted: true, songsSincePrompt: 7 });

    // Corrupted v2 never crashes and falls back cleanly.
    localStorage.setItem('himig_karaoke_support_v2', '{bad-json');
    expect(loadSupportPrefs()).toEqual({ muted: false, songsSincePrompt: 0 });

    // Increment and mute persist under v2.
    localStorage.setItem('himig_karaoke_support_v2', JSON.stringify({ muted: 'yes', songsSincePrompt: -5 }));
    expect(loadSupportPrefs()).toEqual({ muted: false, songsSincePrompt: 0 });
    expect(incrementSupportSongCount()).toBe(1);
    expect(incrementSupportSongCount()).toBe(2);
    saveSupportMuted();
    expect(loadSupportPrefs()).toEqual({ muted: true, songsSincePrompt: 2 });
  });
});
