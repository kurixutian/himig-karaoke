import type { UserProfileData } from './userProfile';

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
