import type { YouTubeResult } from '@himig-karaoke/shared';
import type { UserProfileData } from './userProfile';

const POSITIVE = /karaoke|instrumental|minus\s*one|lyrics?|videoke|sing\s*along/i;
const NEGATIVE = /official\s*(music\s*)?video|live concert|reaction|cover reaction|full album|compilation|1 hour|1:00:|shorts?/i;
const MIN_SEC = 90;
const MAX_SEC = 8 * 60;

export function getLocalArtistAffinity(profile: Pick<UserProfileData, 'songs' | 'favorites'>): Array<{ artist: string; weight: number }> {
  const weights = new Map<string, number>();
  for (const song of Object.values(profile.songs)) {
    const artist = song.channel.trim().toLowerCase();
    if (!artist || artist === 'youtube') continue;
    weights.set(artist, (weights.get(artist) ?? 0) + Math.min(4, Math.max(1, song.validPlayCount)));
  }
  for (const favorite of Object.values(profile.favorites)) {
    const artist = favorite.channel.trim().toLowerCase();
    if (artist && artist !== 'youtube') weights.set(artist, (weights.get(artist) ?? 0) + 2);
  }
  return [...weights].map(([artist, weight]) => ({ artist, weight }));
}

export function normalizeSongIdentity(videoId: string | undefined, title: string): string {
  const id = videoId?.trim().toLowerCase();
  return id ? `v:${id}` : `t:${title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ')}`;
}

export function historyToPlayedRefs(
  history: Array<{ trackId?: string; title: string; skipped?: boolean; failed?: boolean }>,
): Array<{ videoId?: string; title: string }> {
  return history
    .filter((h) => !h.skipped && !h.failed)
    .map((h) => ({
      videoId: h.trackId?.startsWith('yt_') ? h.trackId.slice(3) : undefined,
      title: h.title,
    }));
}

export function getSongBadges(track: { videoId?: string; title: string }, active: Array<{ videoId?: string; title: string }>, played: Array<{ videoId?: string; title: string }>): ('Reserved' | 'Played')[] {
  const titleKey = normalizeSongIdentity(undefined, track.title);
  const matches = (item: { videoId?: string; title: string }) =>
    Boolean(track.videoId && item.videoId && track.videoId.trim().toLowerCase() === item.videoId.trim().toLowerCase()) ||
    normalizeSongIdentity(undefined, item.title) === titleKey;
  return [
    ...(active.some(matches) ? ['Reserved' as const] : []),
    ...(played.some(matches) ? ['Played' as const] : []),
  ];
}

export function scoreKaraokeResult(item: YouTubeResult, query = '', favoriteArtists: string[] = [], frequentTitles: string[] = [], artistAffinity: Array<{ artist: string; weight: number }> = []): number {
  const title = item.title.toLowerCase(); const channel = item.channel.toLowerCase();
  let score = 0;
  if (POSITIVE.test(title)) score += /karaoke|videoke/i.test(title) ? 8 : 7;
  if (NEGATIVE.test(title) || NEGATIVE.test(channel)) score -= 12;
  if (item.durationSec !== null) {
    if (item.durationSec < 60) score -= 18;
    else if (item.durationSec >= MIN_SEC && item.durationSec <= MAX_SEC) score += 3;
    else if (item.durationSec > 3600) score -= 18;
    else if (item.durationSec > MAX_SEC) score -= 7;
  }
  const terms = query.toLowerCase().split(/\s+/).filter((term) => term.length > 2);
  for (const term of terms) if (title.includes(term) || channel.includes(term)) score += 2;
  for (const artist of favoriteArtists) if (artist && `${title} ${channel}`.includes(artist.toLowerCase())) score += 4;
  for (const affinity of artistAffinity) if (affinity.artist && `${title} ${channel}`.includes(affinity.artist.toLowerCase())) score += Math.min(12, affinity.weight * 2);
  for (const song of frequentTitles) if (song && title.includes(song.toLowerCase())) score += 5;
  if (/opm|filipino|tagalog|pinoy/i.test(`${title} ${channel}`)) score += 2;
  if (/pop|alt.?rock|alternative rock/i.test(`${title} ${channel}`)) score += 1;
  return score;
}

export function rankKaraokeResults(items: YouTubeResult[], query = '', favoriteArtists: string[] = [], frequentTitles: string[] = [], artistAffinity: Array<{ artist: string; weight: number }> = []): YouTubeResult[] {
  const ranked = [...items].sort((a, b) => scoreKaraokeResult(b, query, favoriteArtists, frequentTitles, artistAffinity) - scoreKaraokeResult(a, query, favoriteArtists, frequentTitles, artistAffinity));
  const clean = ranked.filter((item) => !(item.durationSec !== null && (item.durationSec < 60 || item.durationSec > 15 * 60)));
  return clean.length ? clean : ranked;
}

export function appendDeduplicated<T>(current: T[], next: T[], key: (item: T) => string): T[] {
  const seen = new Set(current.map(key));
  return [...current, ...next.filter((item) => { const id = key(item); if (seen.has(id)) return false; seen.add(id); return true; })];
}

export function karaokeSuggestions(query: string): string[] {
  const clean = query.trim().replace(/\s+/g, ' ');
  if (!clean) return [];
  return /\b(karaoke|videoke|instrumental|minus one)\b/i.test(clean) ? [clean] : [`${clean} karaoke`, `${clean} instrumental`, `${clean} minus one`];
}
