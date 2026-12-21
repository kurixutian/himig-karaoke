import type { YouTubeResult } from '@himig-karaoke/shared';

export interface UserSongStat {
  videoId: string;
  title: string;
  channel: string;
  thumbnailUrl: string;
  durationSec: number | null;
  playCount: number;
  lastPlayedAt: number;
}

export interface UserSearchEntry {
  query: string;
  count: number;
  lastSearchedAt: number;
}

export interface UserRecCache {
  seedQuery: string;
  fetchedAt: number;
  items: YouTubeResult[];
}

export interface UserProfileData {
  version: 1;
  songs: Record<string, UserSongStat>;
  favorites: Record<string, YouTubeResult>;
  searches: UserSearchEntry[];
  recentPlays: Array<{ videoId: string; title: string; channel: string; thumbnailUrl: string; playedAt: number }>;
  recCache: UserRecCache | null;
}

export interface UserInsights {
  totalPlays: number;
  uniqueTracks: number;
  onRepeatCount: number;
  estimatedMinutes: number;
  onRepeat: UserSongStat[];
  topSongs: UserSongStat[];
  topSearches: UserSearchEntry[];
  recentPlays: UserProfileData['recentPlays'];
}

const STORAGE_KEY = 'himig_ktv_user_profile_v1';
export const ON_REPEAT_THRESHOLD = 3;
export const REC_CACHE_TTL_MS = 10 * 60 * 1000;

function emptyProfile(): UserProfileData {
  return { version: 1, songs: {}, favorites: {}, searches: [], recentPlays: [], recCache: null };
}

export function loadUserProfile(): UserProfileData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyProfile();
    const parsed = JSON.parse(raw) as Partial<UserProfileData>;
    return {
      version: 1,
      songs: parsed.songs && typeof parsed.songs === 'object' ? parsed.songs : {},
      favorites: parsed.favorites && typeof parsed.favorites === 'object' ? parsed.favorites : {},
      searches: Array.isArray(parsed.searches) ? parsed.searches : [],
      recentPlays: Array.isArray(parsed.recentPlays) ? parsed.recentPlays : [],
      recCache: parsed.recCache ?? null,
    };
  } catch {
    return emptyProfile();
  }
}

export function toggleUserFavorite(track: YouTubeResult): UserProfileData {
  const profile = loadUserProfile();
  if (profile.favorites[track.videoId]) {
    delete profile.favorites[track.videoId];
  } else {
    profile.favorites[track.videoId] = track;
  }
  saveUserProfile(profile);
  return profile;
}

export function isUserFavorite(profile: UserProfileData, videoId: string): boolean {
  return Boolean(profile.favorites[videoId]);
}

export function saveUserProfile(profile: UserProfileData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore private-mode/quota errors
  }
}

export function recordUserSearch(rawQuery: string): UserProfileData {
  const query = rawQuery.trim().replace(/\s+/g, ' ').slice(0, 64);
  const profile = loadUserProfile();
  if (!query || query.length < 2 || /^https?:\/\//i.test(query)) return profile;

  const lower = query.toLowerCase();
  const existing = profile.searches.find((s) => s.query.toLowerCase() === lower);
  if (existing) {
    existing.count += 1;
    existing.lastSearchedAt = Date.now();
  } else {
    profile.searches.unshift({ query, count: 1, lastSearchedAt: Date.now() });
  }
  profile.searches.sort((a, b) => b.lastSearchedAt - a.lastSearchedAt);
  profile.searches = profile.searches.slice(0, 30);
  saveUserProfile(profile);
  return profile;
}

export function recordUserSongPlay(track: {
  videoId: string;
  title: string;
  channel: string;
  thumbnailUrl?: string;
  durationSec?: number | null;
}): UserProfileData {
  const profile = loadUserProfile();
  const thumb = track.thumbnailUrl || `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;
  const existing = profile.songs[track.videoId];
  const now = Date.now();

  if (existing) {
    existing.playCount += 1;
    existing.lastPlayedAt = now;
    if (track.title) existing.title = track.title;
    if (track.channel) existing.channel = track.channel;
    if (thumb) existing.thumbnailUrl = thumb;
    if (track.durationSec) existing.durationSec = track.durationSec;
  } else {
    profile.songs[track.videoId] = {
      videoId: track.videoId,
      title: track.title,
      channel: track.channel,
      thumbnailUrl: thumb,
      durationSec: track.durationSec ?? null,
      playCount: 1,
      lastPlayedAt: now,
    };
  }

  profile.recentPlays.unshift({
    videoId: track.videoId,
    title: track.title,
    channel: track.channel,
    thumbnailUrl: thumb,
    playedAt: now,
  });
  profile.recentPlays = profile.recentPlays.slice(0, 40);
  saveUserProfile(profile);
  return profile;
}

export function saveRecommendationCache(seedQuery: string, items: YouTubeResult[]): UserProfileData {
  const profile = loadUserProfile();
  profile.recCache = { seedQuery, fetchedAt: Date.now(), items: items.slice(0, 14) };
  saveUserProfile(profile);
  return profile;
}

export function clearUserProfile(): UserProfileData {
  const blank = emptyProfile();
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
  return blank;
}

export function getTopRecommendationSeed(profile: UserProfileData): string {
  const topSearch = [...profile.searches].sort(
    (a, b) => b.count * 2 + b.lastSearchedAt / 1e12 - (a.count * 2 + a.lastSearchedAt / 1e12),
  )[0];
  if (topSearch) return topSearch.query;

  const topSong = Object.values(profile.songs).sort((a, b) => b.playCount - a.playCount)[0];
  if (topSong) {
    return topSong.title.replace(/\(.*?\)|\[.*?\]|karaoke|videoke|minus\s*one/gi, '').trim().split(' ').slice(0, 3).join(' ');
  }
  return 'OPM hits';
}

export function computeUserInsights(profile: UserProfileData): UserInsights {
  const allSongs = Object.values(profile.songs);
  const totalPlays = allSongs.reduce((sum, s) => sum + s.playCount, 0);
  const estimatedMinutes = Math.round(
    allSongs.reduce((sum, s) => sum + s.playCount * ((s.durationSec ?? 225) / 60), 0),
  );
  const sortedByPlays = [...allSongs].sort(
    (a, b) => b.playCount - a.playCount || b.lastPlayedAt - a.lastPlayedAt,
  );
  const onRepeat = sortedByPlays.filter((s) => s.playCount >= ON_REPEAT_THRESHOLD);
  const topSearches = [...profile.searches]
    .sort((a, b) => b.count - a.count || b.lastSearchedAt - a.lastSearchedAt)
    .slice(0, 8);

  return {
    totalPlays,
    uniqueTracks: allSongs.length,
    onRepeatCount: onRepeat.length,
    estimatedMinutes,
    onRepeat,
    topSongs: sortedByPlays.slice(0, 10),
    topSearches,
    recentPlays: profile.recentPlays.slice(0, 15),
  };
}
