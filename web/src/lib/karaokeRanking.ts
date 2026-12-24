import type { YouTubeResult } from '@himig-karaoke/shared';

const POSITIVE = /karaoke|instrumental|minus\s*one|lyrics?|videoke|sing\s*along/i;
const NEGATIVE = /official\s*(music\s*)?video|live concert|reaction|cover reaction|full album|compilation|1 hour|1:00:|shorts?/i;
const MIN_SEC = 90;
const MAX_SEC = 8 * 60;

export function scoreKaraokeResult(item: YouTubeResult, query = '', favoriteArtists: string[] = [], frequentTitles: string[] = []): number {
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
  for (const song of frequentTitles) if (song && title.includes(song.toLowerCase())) score += 5;
  if (/opm|filipino|tagalog|pinoy/i.test(`${title} ${channel}`)) score += 2;
  if (/pop|alt.?rock|alternative rock/i.test(`${title} ${channel}`)) score += 1;
  return score;
}

export function rankKaraokeResults(items: YouTubeResult[], query = '', favoriteArtists: string[] = [], frequentTitles: string[] = []): YouTubeResult[] {
  const ranked = [...items].sort((a, b) => scoreKaraokeResult(b, query, favoriteArtists, frequentTitles) - scoreKaraokeResult(a, query, favoriteArtists, frequentTitles));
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
