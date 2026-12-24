import type { YouTubeResult } from '@himig-karaoke/shared';

export const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
] as const;

export const PIPED_TIMEOUT_MS = 4500;
export const PIPED_COOLDOWN_MS = 60_000;

const KARAOKE_POS_RE = /\b(karaoke|videoke|minus[\s-]?one|instrumental|sing[\s-]?along|no\s*vocals|backing\s*track|atomic\s*karaoke|goldenkeys|star\s*mic)\b/i;
const KARAOKE_NEG_RE = /\b(official\s*(music\s*)?video|official\s*audio|vevo|reaction|live\s+at|teaser|trailer|shorts|cover)\b/i;
const EMBED_RISK_CHANNEL_RE = /\b(sing\s*king|karafun|pocket\s*songs)\b|vevo$/i;

export function isEmbedRiskChannel(channel: string): boolean {
  return EMBED_RISK_CHANNEL_RE.test(channel.trim());
}

const instanceCooldownUntil = new Map<string, number>();

const BLOCKED_YT_KEY = 'himig_ktv_blocked_yt_v1';
const MAX_BLOCKED_YT = 500;

export function loadBlockedVideoIds(): Set<string> {
  try {
    const raw = localStorage.getItem(BLOCKED_YT_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((id): id is string => typeof id === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

export function markVideoIdBlocked(videoId: string): void {
  const clean = videoId.trim();
  if (!clean) return;
  try {
    const next = loadBlockedVideoIds();
    next.delete(clean);
    next.add(clean);
    const trimmed = Array.from(next).slice(-MAX_BLOCKED_YT);
    localStorage.setItem(BLOCKED_YT_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
}

export function filterBlockedVideos(items: YouTubeResult[]): YouTubeResult[] {
  const blocked = loadBlockedVideoIds();
  if (blocked.size === 0) return items;
  return items.filter((item) => !blocked.has(item.videoId));
}

export function resetPipedCooldowns(): void {
  instanceCooldownUntil.clear();
}

export function isKaraokeTrack(title: string, channel: string): boolean {
  const combined = `${title} ${channel}`;
  if (KARAOKE_POS_RE.test(combined)) return true;
  if (KARAOKE_NEG_RE.test(combined)) return false;
  return false;
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;

  try {
    const url = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const seg = url.pathname.split('/').filter(Boolean)[0] ?? '';
      return /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : null;
    }
    if (host.endsWith('youtube.com')) {
      const v = url.searchParams.get('v') ?? '';
      if (/^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const embedIdx = parts.findIndex((p) => p === 'embed' || p === 'shorts' || p === 'live');
      if (embedIdx >= 0 && parts[embedIdx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[embedIdx + 1])) {
        return parts[embedIdx + 1];
      }
    }
  } catch {
    // not a URL
  }
  return null;
}

export function buildYouTubeEmbedUrl(videoId: string): string {
  const origin = typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : '';
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0&modestbranding=1&playsinline=1&enablejsapi=1${origin}`;
}

export function rankKaraoke(items: YouTubeResult[], strictOnly: boolean): YouTubeResult[] {
  const scored = items.map((item) => {
    const hit = KARAOKE_POS_RE.test(`${item.title} ${item.channel}`);
    const neg = KARAOKE_NEG_RE.test(`${item.title} ${item.channel}`);
    const risky = isEmbedRiskChannel(item.channel);
    const score = (hit ? 3 : 0) - (neg && !hit ? 4 : 0) - (risky ? 10 : 0);
    return { item, score, hit, risky };
  });
  const matched = strictOnly ? scored.filter((s) => s.hit) : scored;
  const safe = matched.filter((s) => !s.risky);
  const pool = safe.length > 0 ? safe : matched;
  return pool.sort((a, b) => b.score - a.score).map((s) => s.item);
}

interface PipedResponseItem {
  url?: string;
  title?: string;
  uploaderName?: string;
  duration?: number;
  thumbnail?: string;
  type?: string;
}

export interface PipedSearchPage { results: YouTubeResult[]; nextPageToken: string | null }

function parsePipedItems(items: PipedResponseItem[] | undefined): YouTubeResult[] {
  return (items ?? [])
    .filter((i) => !i.type || i.type === 'stream')
    .map((i) => {
      const idMatch = (i.url ?? '').match(/[?&]v=([a-zA-Z0-9_-]{11})/);
      const videoId = idMatch?.[1] ?? '';
      if (!videoId) return null;
      return {
        id: `yt_${videoId}`,
        videoId,
        source: 'youtube' as const,
        title: i.title || 'YouTube Karaoke',
        channel: i.uploaderName || 'YouTube',
        durationSec: typeof i.duration === 'number' && i.duration > 0 ? Math.round(i.duration) : null,
        thumbnailUrl: i.thumbnail || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      };
    })
    .filter((x): x is YouTubeResult => x !== null);
}

export interface FetchPipedOptions {
  instances?: readonly string[];
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  cooldownMs?: number;
  now?: () => number;
}

export async function fetchPipedPage(query: string, options: FetchPipedOptions = {}, pageToken?: string | null): Promise<PipedSearchPage> {
  const instances = options.instances ?? PIPED_INSTANCES;
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? PIPED_TIMEOUT_MS;
  const cooldownMs = options.cooldownMs ?? PIPED_COOLDOWN_MS;
  const now = options.now ?? Date.now;
  let selected: string | undefined;
  let providerToken: string | undefined;
  if (pageToken) {
    try {
      const decoded = JSON.parse(pageToken) as { base?: unknown; token?: unknown };
      if (typeof decoded.base === 'string' && typeof decoded.token === 'string' && instances.includes(decoded.base)) {
        selected = decoded.base; providerToken = decoded.token;
      }
    } catch { /* invalid cursor falls back to a fresh query */ }
  }
  const healthy = selected ? [selected] : instances.filter((base) => (instanceCooldownUntil.get(base) ?? 0) <= now());
  if (healthy.length === 0) return { results: [], nextPageToken: null };
  const controllers = healthy.map(() => new AbortController());
  const timers: ReturnType<typeof setTimeout>[] = [];
  let settled = false;
  const tasks = healthy.map((base, idx) => {
    const controller = controllers[idx];
    const timer = setTimeout(() => { controller.abort(); if (!settled) instanceCooldownUntil.set(base, now() + cooldownMs); }, timeoutMs);
    timers.push(timer);
    return (async () => {
      try {
        const url = providerToken
          ? `${base}/nextpage/search?nextpage=${encodeURIComponent(providerToken)}`
          : `${base}/search?q=${encodeURIComponent(query)}&filter=videos`;
        const res = await fetchImpl(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`Piped HTTP ${res.status}`);
        const data = await res.json() as { items?: PipedResponseItem[]; nextpage?: unknown };
        const results = parsePipedItems(data.items);
        if (!results.length) throw new Error('Empty Piped response');
        const nextPageToken = typeof data.nextpage === 'string' && data.nextpage
          ? JSON.stringify({ base, token: data.nextpage }) : null;
        return { results, nextPageToken };
      } catch (error) {
        if (!settled && !(error instanceof Error && /Piped HTTP|Empty Piped/.test(error.message))) instanceCooldownUntil.set(base, now() + cooldownMs);
        throw error;
      } finally { clearTimeout(timer); }
    })();
  });
  try {
    const winner = await Promise.any(tasks);
    settled = true; controllers.forEach((controller) => { if (!controller.signal.aborted) controller.abort(); });
    return winner;
  } catch { settled = true; return { results: [], nextPageToken: null }; }
  finally { timers.forEach(clearTimeout); }
}

export async function fetchPiped(
  query: string,
  options: FetchPipedOptions = {},
): Promise<YouTubeResult[]> {
  const instances = options.instances ?? PIPED_INSTANCES;
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? PIPED_TIMEOUT_MS;
  const cooldownMs = options.cooldownMs ?? PIPED_COOLDOWN_MS;
  const now = options.now ?? Date.now;

  const currentTime = now();
  const healthy = instances.filter((base) => (instanceCooldownUntil.get(base) ?? 0) <= currentTime);
  if (healthy.length === 0) return [];

  const controllers = healthy.map(() => new AbortController());
  const timers: ReturnType<typeof setTimeout>[] = [];
  let settled = false;

  const tasks = healthy.map((base, idx) => {
    const controller = controllers[idx];
    const timer = setTimeout(() => {
      controller.abort();
      if (!settled) {
        instanceCooldownUntil.set(base, now() + cooldownMs);
      }
    }, timeoutMs);
    timers.push(timer);

    return (async (): Promise<YouTubeResult[]> => {
      try {
        const res = await fetchImpl(
          `${base}/search?q=${encodeURIComponent(query)}&filter=videos`,
          { signal: controller.signal },
        );
        if (!res.ok) {
          if (res.status >= 500 || res.status === 429) {
            instanceCooldownUntil.set(base, now() + cooldownMs);
          }
          const httpErr = new Error(`Piped HTTP ${res.status}`);
          httpErr.name = 'PipedHttpError';
          throw httpErr;
        }
        const data = (await res.json()) as { items?: PipedResponseItem[] };
        const items = parsePipedItems(data.items);
        if (items.length === 0) {
          const emptyErr = new Error('Empty Piped response');
          emptyErr.name = 'PipedEmptyError';
          throw emptyErr;
        }
        return items;
      } catch (err) {
        const errName = err instanceof Error ? err.name : '';
        if (!settled && errName !== 'PipedHttpError' && errName !== 'PipedEmptyError') {
          instanceCooldownUntil.set(base, now() + cooldownMs);
        }
        throw err;
      } finally {
        clearTimeout(timer);
      }
    })();
  });

  try {
    const winner = await Promise.any(tasks);
    settled = true;
    for (const c of controllers) {
      if (!c.signal.aborted) c.abort();
    }
    return winner;
  } catch {
    settled = true;
    return [];
  } finally {
    for (const timer of timers) clearTimeout(timer);
  }
}

export const VOCAL_KEY_CHIPS = [
  { id: 'male', label: 'Male Key', suffix: 'male key' },
  { id: 'female', label: 'Female Key', suffix: 'female key' },
  { id: 'lower', label: 'Lower Key', suffix: 'lower key' },
  { id: 'duet', label: 'Duet', suffix: 'duet' },
] as const;

export type VocalKeyChipId = (typeof VOCAL_KEY_CHIPS)[number]['id'];

export function applyVocalKeyModifier(rawQuery: string, keyChip: VocalKeyChipId | null): string {
  const clean = rawQuery.trim();
  if (!clean || !keyChip) return clean;
  const spec = VOCAL_KEY_CHIPS.find((c) => c.id === keyChip);
  if (!spec) return clean;
  const re = new RegExp(`\\b${spec.suffix}\\b`, 'i');
  return re.test(clean) ? clean : `${clean} ${spec.suffix}`;
}

export function filterAndRankKaraokeResults(
  raw: YouTubeResult[],
  karaokeOnly: boolean,
): { results: YouTubeResult[]; filteredOutCount: number } {
  const unblocked = filterBlockedVideos(raw);
  const matched = rankKaraoke(unblocked, karaokeOnly);
  return {
    results: matched.slice(0, 14),
    filteredOutCount: karaokeOnly ? Math.max(0, unblocked.length - matched.length) : 0,
  };
}

export async function searchYouTubeBrowser(
  rawQuery: string,
  karaokeOnly: boolean,
  pageToken?: string | null,
): Promise<{ results: YouTubeResult[]; fallbackUrl: string | null; filteredOutCount: number; nextPageToken: string | null }> {
  const clean = rawQuery.trim();
  if (!clean) return { results: [], fallbackUrl: null, filteredOutCount: 0, nextPageToken: null };

  const alreadyHas = /\bkaraoke\b/i.test(clean);
  const primaryQuery = karaokeOnly && !alreadyHas ? `${clean} karaoke instrumental` : clean;
  const fallbackUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(primaryQuery)}`;

  const page = await fetchPipedPage(primaryQuery, {}, pageToken);
  let raw = page.results;
  if (pageToken) {
    const { results, filteredOutCount } = filterAndRankKaraokeResults(raw, karaokeOnly);
    return { results, fallbackUrl, filteredOutCount, nextPageToken: page.nextPageToken };
  }
  if (karaokeOnly && rankKaraoke(raw, true).length < 3) {
    const extra = await fetchPiped(`${clean} videoke`);
    const seen = new Set(raw.map((r) => r.videoId));
    raw = [...raw, ...extra.filter((r) => !seen.has(r.videoId))];
  }

  const { results, filteredOutCount } = filterAndRankKaraokeResults(raw, karaokeOnly);
  return { results, fallbackUrl, filteredOutCount, nextPageToken: page.nextPageToken };
}
