import type { YouTubeResult } from '@himig-karaoke/shared';

export interface UserSongStat {
  videoId: string;
  title: string;
  channel: string;
  thumbnailUrl: string;
  durationSec: number | null;
  source: 'youtube' | 'local';
  validPlayCount: number;
  reserveCount: number;
  pinnedCache: boolean;
  cachedAt: number | null;
  localCacheKey?: string;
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
  version: 2;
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

export interface TrackMutationInput {
  videoId: string;
  title: string;
  channel: string;
  thumbnailUrl?: string;
  durationSec?: number | null;
  source?: 'youtube' | 'local';
  localCacheKey?: string;
}

export const PROFILE_STORAGE_KEY_V1 = 'himig_ktv_user_profile_v1';
export const PROFILE_STORAGE_KEY_V2 = 'himig_ktv_user_profile_v2';
export const INSIGHTS_STORAGE_KEY_V1 = 'himig_user_insights_v1';
const LEGACY_ONBOARD_KEY_V1 = 'himig_ktv_onboarded_v1';

export const ON_REPEAT_THRESHOLD = 3;
export const AUTO_CACHE_PLAY_THRESHOLD = 3;
export const REC_CACHE_TTL_MS = 10 * 60 * 1000;

function emptyProfile(): UserProfileData {
  return { version: 2, songs: {}, favorites: {}, searches: [], recentPlays: [], recCache: null };
}

function normalizeSongStat(id: string, raw: Record<string, unknown>): UserSongStat {
  const legacyCount = typeof raw.playCount === 'number' && Number.isFinite(raw.playCount) ? raw.playCount : 0;
  const validPlayCount =
    typeof raw.validPlayCount === 'number' && Number.isFinite(raw.validPlayCount)
      ? raw.validPlayCount
      : legacyCount;
  const reserveCount =
    typeof raw.reserveCount === 'number' && Number.isFinite(raw.reserveCount)
      ? raw.reserveCount
      : validPlayCount;
  const pinnedCache = Boolean(raw.pinnedCache);
  const cachedAt =
    typeof raw.cachedAt === 'number' && Number.isFinite(raw.cachedAt)
      ? raw.cachedAt
      : validPlayCount >= AUTO_CACHE_PLAY_THRESHOLD || pinnedCache
        ? (typeof raw.lastPlayedAt === 'number' ? raw.lastPlayedAt : Date.now())
        : null;
  return {
    videoId: typeof raw.videoId === 'string' ? raw.videoId : id,
    title: typeof raw.title === 'string' ? raw.title : 'Untitled',
    channel: typeof raw.channel === 'string' ? raw.channel : 'YouTube',
    thumbnailUrl:
      typeof raw.thumbnailUrl === 'string' && raw.thumbnailUrl
        ? raw.thumbnailUrl
        : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    durationSec: typeof raw.durationSec === 'number' && raw.durationSec > 0 ? raw.durationSec : null,
    source: raw.source === 'local' ? 'local' : 'youtube',
    validPlayCount,
    reserveCount,
    pinnedCache,
    cachedAt,
    localCacheKey: typeof raw.localCacheKey === 'string' ? raw.localCacheKey : undefined,
    lastPlayedAt: typeof raw.lastPlayedAt === 'number' ? raw.lastPlayedAt : 0,
  };
}

function normalizeSongs(raw: unknown): Record<string, UserSongStat> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, UserSongStat> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (v && typeof v === 'object') out[k] = normalizeSongStat(k, v as Record<string, unknown>);
  }
  return out;
}

export function loadUserProfile(): UserProfileData {
  try {
    localStorage.removeItem(LEGACY_ONBOARD_KEY_V1);
    const rawV2 = localStorage.getItem(PROFILE_STORAGE_KEY_V2);
    const profileRaw = rawV2 ? JSON.parse(rawV2) as Partial<UserProfileData> : null;
    const rawInsights = localStorage.getItem(INSIGHTS_STORAGE_KEY_V1);
    if (rawInsights) {
      const insights = JSON.parse(rawInsights) as Record<string, unknown>;
      if (insights.version === 1) return {
        version: 2,
        songs: normalizeSongs(insights.songs),
        favorites: insights.favorites && typeof insights.favorites === 'object' ? insights.favorites as Record<string, YouTubeResult> : {},
        searches: Array.isArray(insights.searches) ? insights.searches as UserSearchEntry[] : [],
        recentPlays: Array.isArray(insights.recentPlays) ? insights.recentPlays as UserProfileData['recentPlays'] : [],
        recCache: profileRaw?.recCache ?? null,
      };
    }
    if (rawV2) {
      const p = profileRaw!;
      const migrated = {
        version: 2 as const,
        songs: normalizeSongs(p.songs),
        favorites: p.favorites && typeof p.favorites === 'object' ? p.favorites : {},
        searches: Array.isArray(p.searches) ? p.searches : [],
        recentPlays: Array.isArray(p.recentPlays) ? p.recentPlays : [],
        recCache: p.recCache ?? null,
      };
      localStorage.setItem(INSIGHTS_STORAGE_KEY_V1, JSON.stringify({ version: 1, songs: migrated.songs, favorites: migrated.favorites, searches: migrated.searches, recentPlays: migrated.recentPlays }));
      return migrated;
    }

    const rawV1 = localStorage.getItem(PROFILE_STORAGE_KEY_V1);
    if (!rawV1) return emptyProfile();
    const p = JSON.parse(rawV1) as Record<string, unknown>;
    const migrated: UserProfileData = {
      version: 2,
      songs: normalizeSongs(p.songs),
      favorites: p.favorites && typeof p.favorites === 'object' ? (p.favorites as Record<string, YouTubeResult>) : {},
      searches: Array.isArray(p.searches) ? (p.searches as UserSearchEntry[]) : [],
      recentPlays: Array.isArray(p.recentPlays) ? (p.recentPlays as UserProfileData['recentPlays']) : [],
      recCache: (p.recCache as UserRecCache | null | undefined) ?? null,
    };
    saveUserProfile(migrated);
    return migrated;
  } catch {
    return emptyProfile();
  }
}

export function saveUserProfile(profile: UserProfileData): void {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY_V2, JSON.stringify(profile));
    localStorage.setItem(INSIGHTS_STORAGE_KEY_V1, JSON.stringify({ version: 1, songs: profile.songs, favorites: profile.favorites, searches: profile.searches, recentPlays: profile.recentPlays }));
  } catch {
    // ignore private-mode/quota errors
  }
}

export function exportUserInsights(profile: UserProfileData): string {
  return JSON.stringify({ version: 1, songs: profile.songs, favorites: profile.favorites, searches: profile.searches, recentPlays: profile.recentPlays }, null, 2);
}

function normalizeFavorites(raw: unknown): Record<string, YouTubeResult> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, YouTubeResult> = {};
  for (const v of Object.values(raw as Record<string, unknown>)) {
    if (!v || typeof v !== 'object') continue;
    const item = v as Record<string, unknown>;
    const videoId = typeof item.videoId === 'string' && item.videoId.trim() ? item.videoId.trim() : '';
    const title = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : '';
    if (!videoId || !title) continue;
    out[videoId] = {
      id: typeof item.id === 'string' && item.id.trim() ? item.id : `yt_${videoId}`,
      videoId,
      source: 'youtube',
      title,
      channel: typeof item.channel === 'string' && item.channel.trim() ? item.channel : 'YouTube',
      durationSec: typeof item.durationSec === 'number' && Number.isFinite(item.durationSec) && item.durationSec > 0 ? item.durationSec : null,
      thumbnailUrl: typeof item.thumbnailUrl === 'string' && item.thumbnailUrl ? item.thumbnailUrl : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    };
  }
  return out;
}

export function mergeUserInsightsImport(
  raw: unknown,
  current: UserProfileData,
  mode: 'merge' | 'replace' = 'merge',
): UserProfileData | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (value.version !== 1 || !value.songs || typeof value.songs !== 'object') return null;
  const incoming = normalizeSongs(value.songs);
  const incomingFavorites = normalizeFavorites(value.favorites);
  const incomingSearches: UserSearchEntry[] = [];
  if (Array.isArray(value.searches)) {
    for (const item of value.searches) {
      if (!item || typeof item !== 'object') continue;
      const s = item as UserSearchEntry;
      if (typeof s.query !== 'string' || !s.query.trim() || typeof s.count !== 'number' || !Number.isFinite(s.count)) continue;
      incomingSearches.push({ query: s.query.slice(0, 64), count: Math.max(1, s.count), lastSearchedAt: typeof s.lastSearchedAt === 'number' ? s.lastSearchedAt : 0 });
    }
  }
  const incomingRecent = Array.isArray(value.recentPlays)
    ? value.recentPlays.filter((x): x is UserProfileData['recentPlays'][number] => Boolean(x && typeof x === 'object' && typeof (x as { videoId?: unknown }).videoId === 'string' && typeof (x as { playedAt?: unknown }).playedAt === 'number'))
    : [];

  if (mode === 'replace') {
    return {
      ...current,
      songs: incoming,
      favorites: incomingFavorites,
      searches: incomingSearches.slice(0, 100),
      recentPlays: incomingRecent.sort((a, b) => b.playedAt - a.playedAt).slice(0, 100),
    };
  }

  const songs = { ...current.songs };
  for (const [id, song] of Object.entries(incoming)) {
    const old = songs[id];
    songs[id] = old
      ? {
          ...old,
          ...song,
          validPlayCount: Math.max(old.validPlayCount, song.validPlayCount),
          reserveCount: Math.max(old.reserveCount, song.reserveCount),
          lastPlayedAt: Math.max(old.lastPlayedAt, song.lastPlayedAt),
          pinnedCache: old.pinnedCache || song.pinnedCache,
          cachedAt: old.cachedAt ?? song.cachedAt,
          localCacheKey: old.localCacheKey ?? song.localCacheKey,
        }
      : song;
  }
  const favorites = { ...current.favorites, ...incomingFavorites };
  const searches = [...current.searches];
  for (const s of incomingSearches) {
    const existing = searches.find((x) => x.query.toLowerCase() === s.query.toLowerCase());
    if (existing) {
      existing.count = Math.max(existing.count, s.count);
      existing.lastSearchedAt = Math.max(existing.lastSearchedAt, s.lastSearchedAt);
    } else {
      searches.push(s);
    }
  }
  return {
    ...current,
    songs,
    favorites,
    searches: searches.slice(0, 100),
    recentPlays: [...current.recentPlays, ...incomingRecent].sort((a, b) => b.playedAt - a.playedAt).slice(0, 100),
  };
}

export function toggleUserFavorite(track: YouTubeResult): UserProfileData {
  const profile = loadUserProfile();
  if (profile.favorites[track.videoId]) delete profile.favorites[track.videoId];
  else profile.favorites[track.videoId] = track;
  saveUserProfile(profile);
  return profile;
}

export function isUserFavorite(profile: UserProfileData, videoId: string): boolean {
  return Boolean(profile.favorites[videoId]);
}

export function recordUserSearch(rawQuery: string): UserProfileData {
  const query = rawQuery.trim().replace(/\s+/g, ' ').slice(0, 64);
  const profile = loadUserProfile();
  if (!query || query.length < 2 || /^https?:\/\//i.test(query)) return profile;
  const lower = query.toLowerCase();
  const existing = profile.searches.find((s) => s.query.toLowerCase() === lower);
  if (existing) { existing.count += 1; existing.lastSearchedAt = Date.now(); }
  else profile.searches.unshift({ query, count: 1, lastSearchedAt: Date.now() });
  profile.searches.sort((a, b) => b.lastSearchedAt - a.lastSearchedAt);
  profile.searches = profile.searches.slice(0, 30);
  saveUserProfile(profile);
  return profile;
}

export function removeUserSearch(rawQuery: string): UserProfileData {
  const lower = rawQuery.trim().toLowerCase();
  const profile = loadUserProfile();
  profile.searches = profile.searches.filter((s) => s.query.toLowerCase() !== lower);
  saveUserProfile(profile);
  return profile;
}

export function recordUserSongReserve(track: TrackMutationInput): UserProfileData {
  const profile = loadUserProfile();
  const thumb = track.thumbnailUrl || (track.source === 'local' ? '' : `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`);
  const existing = profile.songs[track.videoId];
  if (existing) {
    existing.reserveCount += 1;
    if (track.title) existing.title = track.title;
    if (track.channel) existing.channel = track.channel;
    if (thumb) existing.thumbnailUrl = thumb;
    if (track.durationSec) existing.durationSec = track.durationSec;
    if (track.localCacheKey) existing.localCacheKey = track.localCacheKey;
  } else {
    profile.songs[track.videoId] = {
      videoId: track.videoId, title: track.title, channel: track.channel, thumbnailUrl: thumb,
      durationSec: track.durationSec ?? null, source: track.source ?? 'youtube',
      validPlayCount: 0, reserveCount: 1, pinnedCache: false, cachedAt: null,
      localCacheKey: track.localCacheKey, lastPlayedAt: 0,
    };
  }
  saveUserProfile(profile);
  return profile;
}

export function recordUserValidPlay(track: TrackMutationInput): { profile: UserProfileData; newlyCached: boolean } {
  const profile = loadUserProfile();
  const thumb = track.thumbnailUrl || (track.source === 'local' ? '' : `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`);
  const now = Date.now();
  let stat = profile.songs[track.videoId];
  let newlyCached = false;

  if (stat) {
    stat.validPlayCount += 1;
    stat.lastPlayedAt = now;
    if (track.title) stat.title = track.title;
    if (track.channel) stat.channel = track.channel;
    if (thumb) stat.thumbnailUrl = thumb;
    if (track.durationSec) stat.durationSec = track.durationSec;
    if (track.localCacheKey) stat.localCacheKey = track.localCacheKey;
  } else {
    stat = {
      videoId: track.videoId, title: track.title, channel: track.channel, thumbnailUrl: thumb,
      durationSec: track.durationSec ?? null, source: track.source ?? 'youtube',
      validPlayCount: 1, reserveCount: 1, pinnedCache: false, cachedAt: null,
      localCacheKey: track.localCacheKey, lastPlayedAt: now,
    };
    profile.songs[track.videoId] = stat;
  }

  if (stat.validPlayCount >= AUTO_CACHE_PLAY_THRESHOLD && stat.cachedAt === null) {
    stat.cachedAt = now;
    newlyCached = true;
  }

  profile.recentPlays.unshift({ videoId: track.videoId, title: track.title, channel: track.channel, thumbnailUrl: thumb, playedAt: now });
  profile.recentPlays = profile.recentPlays.slice(0, 40);
  saveUserProfile(profile);
  return { profile, newlyCached };
}

export function toggleUserPinnedCache(track: TrackMutationInput): UserProfileData {
  const profile = loadUserProfile();
  const thumb = track.thumbnailUrl || (track.source === 'local' ? '' : `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`);
  const now = Date.now();
  const existing = profile.songs[track.videoId];
  if (existing) {
    existing.pinnedCache = !existing.pinnedCache;
    if (existing.pinnedCache && existing.cachedAt === null) existing.cachedAt = now;
    else if (!existing.pinnedCache && existing.validPlayCount < AUTO_CACHE_PLAY_THRESHOLD) existing.cachedAt = null;
  } else {
    profile.songs[track.videoId] = {
      videoId: track.videoId, title: track.title, channel: track.channel, thumbnailUrl: thumb,
      durationSec: track.durationSec ?? null, source: track.source ?? 'youtube',
      validPlayCount: 0, reserveCount: 0, pinnedCache: true, cachedAt: now,
      localCacheKey: track.localCacheKey, lastPlayedAt: 0,
    };
  }
  saveUserProfile(profile);
  return profile;
}

export function setUserLocalCacheKey(trackId: string, localCacheKey: string | undefined): UserProfileData {
  const profile = loadUserProfile();
  const stat = profile.songs[trackId];
  if (!stat) return profile;
  stat.localCacheKey = localCacheKey;
  if (localCacheKey && stat.cachedAt === null) stat.cachedAt = Date.now();
  saveUserProfile(profile);
  return profile;
}

export function clearAllLocalCacheKeys(): UserProfileData {
  const profile = loadUserProfile();
  for (const stat of Object.values(profile.songs)) {
    if (stat.localCacheKey !== undefined) {
      delete stat.localCacheKey;
      if (stat.validPlayCount < AUTO_CACHE_PLAY_THRESHOLD && !stat.pinnedCache) {
        stat.cachedAt = null;
      }
    }
  }
  saveUserProfile(profile);
  return profile;
}

export function getCachedTracks(profile: UserProfileData): UserSongStat[] {
  return Object.values(profile.songs)
    .filter((s) => s.validPlayCount >= AUTO_CACHE_PLAY_THRESHOLD || s.pinnedCache || Boolean(s.localCacheKey))
    .sort((a, b) => Number(b.pinnedCache) - Number(a.pinnedCache) || b.validPlayCount - a.validPlayCount || (b.cachedAt ?? 0) - (a.cachedAt ?? 0));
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
    localStorage.removeItem(INSIGHTS_STORAGE_KEY_V1);
    localStorage.removeItem(PROFILE_STORAGE_KEY_V2);
    localStorage.removeItem(PROFILE_STORAGE_KEY_V1);
  } catch { /* ignore */ }
  return blank;
}

const DISCOVERY_SEEDS = [
  'OPM karaoke hits',
  'Pinoy ballad karaoke',
  'Hugot karaoke songs',
  '90s OPM karaoke',
  'acoustic OPM karaoke',
  'classic love songs karaoke',
  'pop ballad karaoke',
  'duet karaoke songs',
  'R&B karaoke',
  'rock ballad karaoke',
  '80s love songs karaoke',
  'harana acoustic karaoke',
  'indie OPM karaoke',
  'sentimental karaoke',
] as const;

const GENERIC_KARAOKE_CHANNEL_RE = /\b(karaoke|videoke|covers?\s*ph|sing\s*star|atomic|minus\s*one|instrumental|hd\s*tracks|youtube|tambayan|star\s*mic|golden\s*keys|lyrics?|official|channel|music|tv|records|entertainment|vevo|studio|audio)\b/i;

function pickRandom<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function cleanSongSeed(title: string): string {
  return title
    .replace(/\(.*?\)|\[.*?\]/g, '')
    .replace(/\b(karaoke|videoke|minus\s*one|instrumental|lyrics?|hd|4k|official|version|cover|sing\s*along|with|guide|melody|vocal|key)\b/gi, '')
    .replace(/[-–—|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .slice(0, 3)
    .join(' ');
}

export function normalizeKaraokeBaseTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, '')
    .replace(/\b(karaoke|videoke|minus\s*one|instrumental|lyrics?|hd|4k|official|version|sing\s*along|male|female|lower|higher|key|acoustic|piano|guitar|with|guide|melody)\b/gi, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function extractArtistFromKaraokeTitle(title: string, channel = ''): string | null {
  const cleanPart = (raw: string) =>
    raw
      .replace(/\(.*?\)|\[.*?\]/g, '')
      .replace(/\b(karaoke|videoke|minus\s*one|instrumental|lyrics?|hd|4k|official|version|cover|sing\s*along|female|male|lower|higher|key)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

  const dashed = title.split(/\s*[-–—|]\s*/).map(cleanPart).filter(Boolean);
  if (dashed.length >= 2) {
    // Common karaoke format: "SONG TITLE - Artist Name" (or "Artist - Song").
    // Prefer the trailing segment if it looks like an artist name (1-4 words, not generic).
    for (const candidate of [dashed[1], dashed[0]]) {
      const words = candidate.split(' ').filter(Boolean);
      if (words.length >= 1 && words.length <= 4 && !/^\d+$/.test(candidate) && !GENERIC_KARAOKE_CHANNEL_RE.test(candidate)) {
        return candidate;
      }
    }
  }

  const byMatch = cleanPart(title).match(/\bby\s+([A-Za-z0-9&'.\s]{2,32})$/i);
  if (byMatch?.[1]) {
    const candidate = byMatch[1].trim();
    if (candidate.split(' ').length <= 4 && !GENERIC_KARAOKE_CHANNEL_RE.test(candidate)) return candidate;
  }

  const cleanChannel = cleanPart(channel);
  if (cleanChannel && cleanChannel.length >= 2 && cleanChannel.length <= 32 && !GENERIC_KARAOKE_CHANNEL_RE.test(cleanChannel)) {
    return cleanChannel;
  }
  return null;
}

export interface RecommendationSeedOptions {
  excludeSeeds?: string[];
  roomQueueTitles?: string[];
}

export function getRecommendationSeeds(
  profile: UserProfileData,
  count = 2,
  roomNowPlayingTitle?: string | null,
  options?: RecommendationSeedOptions,
): string[] {
  const picked: string[] = [];
  const used = new Set<string>();
  const excluded = new Set((options?.excludeSeeds ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean));

  const pushUnique = (seed: string, allowExcluded = false) => {
    const clean = seed.trim().replace(/\s+/g, ' ');
    const key = clean.toLowerCase();
    if (!clean || used.has(key)) return false;
    if (!allowExcluded && excluded.has(key)) return false;
    used.add(key);
    picked.push(clean);
    return true;
  };

  // 1) Transient room "now playing" vibe (never persisted to localStorage).
  const roomArtist = roomNowPlayingTitle ? extractArtistFromKaraokeTitle(roomNowPlayingTitle) : null;
  const roomClean = roomNowPlayingTitle ? cleanSongSeed(roomNowPlayingTitle) : '';
  if (count >= 2 && roomClean) {
    const primaryRoomSeed = `${roomClean} karaoke`;
    if (!pushUnique(primaryRoomSeed) && roomArtist) {
      pushUnique(`${roomArtist} karaoke hits`);
    }
  }

  // 2) Weighted personal taste pool from Insights (plays + pinned), Favorites, Searches, and active queue.
  const tastePool: Array<{ seed: string; weight: number }> = [];
  const seenTaste = new Set<string>();
  const addTaste = (raw: string, weight: number) => {
    const clean = raw.trim().replace(/\s+/g, ' ');
    const key = clean.toLowerCase();
    if (!clean || seenTaste.has(key) || excluded.has(key)) return;
    seenTaste.add(key);
    tastePool.push({ seed: clean, weight: Math.max(1, weight) });
  };

  const now = Date.now();
  const favSongs = Object.values(profile.favorites).slice(0, 12);
  for (const fav of favSongs) {
    const artist = extractArtistFromKaraokeTitle(fav.title, fav.channel);
    if (artist) addTaste(`${artist} karaoke`, 5);
  }

  const playedSongs = Object.values(profile.songs)
    .filter((s) => s.source === 'youtube' && (s.validPlayCount > 0 || s.pinnedCache))
    .sort((a, b) => Number(b.pinnedCache) - Number(a.pinnedCache) || b.validPlayCount - a.validPlayCount || b.lastPlayedAt - a.lastPlayedAt)
    .slice(0, 12);
  for (const song of playedSongs) {
    const recencyBoost = now - song.lastPlayedAt < 7 * 86_400_000 ? 2 : 0;
    const weight = Math.min(8, Math.max(1, song.validPlayCount) + (song.pinnedCache ? 2 : 0) + recencyBoost);
    const artist = extractArtistFromKaraokeTitle(song.title, song.channel);
    if (artist) addTaste(`${artist} karaoke`, weight);
    else {
      const cleanTitle = cleanSongSeed(song.title);
      if (cleanTitle) addTaste(`${cleanTitle} style karaoke`, Math.max(1, weight - 1));
    }
  }

  for (const qTitle of (options?.roomQueueTitles ?? []).slice(0, 6)) {
    const artist = extractArtistFromKaraokeTitle(qTitle);
    if (artist) addTaste(`${artist} karaoke`, 4);
  }

  for (const s of [...profile.searches].sort((a, b) => b.count - a.count || b.lastSearchedAt - a.lastSearchedAt).slice(0, 8)) {
    const words = s.query.replace(/\b(karaoke|videoke|minus\s*one|instrumental)\b/gi, '').trim();
    if (words && words.split(' ').length <= 4) addTaste(`${words} karaoke`, Math.min(5, 1 + s.count));
  }

  const pickWeighted = (pool: Array<{ seed: string; weight: number }>): string | null => {
    const avail = pool.filter((p) => !used.has(p.seed.toLowerCase()));
    if (!avail.length) return null;
    const total = avail.reduce((sum, p) => sum + p.weight, 0);
    let roll = Math.random() * total;
    for (const entry of avail) {
      roll -= entry.weight;
      if (roll <= 0) return entry.seed;
    }
    return pickRandom(avail).seed;
  };

  // Use up to (count - 1) personal taste seeds so at least 1 slot stays fresh discovery.
  while (picked.length < Math.max(1, count - 1) && tastePool.length > 0) {
    const nextTaste = pickWeighted(tastePool);
    if (!nextTaste) break;
    pushUnique(nextTaste);
  }

  // 3) Fill remaining slots with shuffled discovery seeds (avoiding recently used seeds first).
  const shuffledDiscovery = [...DISCOVERY_SEEDS].sort(() => Math.random() - 0.5);
  for (const seed of shuffledDiscovery) {
    if (picked.length >= count) break;
    pushUnique(seed);
  }
  for (const seed of shuffledDiscovery) {
    if (picked.length >= count) break;
    pushUnique(seed, true);
  }
  return picked.slice(0, count);
}

export function getTopRecommendationSeed(profile: UserProfileData): string {
  return getRecommendationSeeds(profile, 1)[0] ?? 'OPM karaoke hits';
}

export function computeUserInsights(profile: UserProfileData): UserInsights {
  const allSongs = Object.values(profile.songs).filter((s) => s.validPlayCount > 0);
  const totalPlays = allSongs.reduce((sum, s) => sum + s.validPlayCount, 0);
  const estimatedMinutes = Math.round(allSongs.reduce((sum, s) => sum + s.validPlayCount * ((s.durationSec ?? 225) / 60), 0));
  const sortedByPlays = [...allSongs].sort((a, b) => b.validPlayCount - a.validPlayCount || b.lastPlayedAt - a.lastPlayedAt);
  const onRepeat = sortedByPlays.filter((s) => s.validPlayCount >= ON_REPEAT_THRESHOLD);
  const topSearches = [...profile.searches].sort((a, b) => b.count - a.count || b.lastSearchedAt - a.lastSearchedAt).slice(0, 8);
  return { totalPlays, uniqueTracks: allSongs.length, onRepeatCount: onRepeat.length, estimatedMinutes, onRepeat, topSongs: sortedByPlays.slice(0, 10), topSearches, recentPlays: profile.recentPlays.slice(0, 15) };
}
