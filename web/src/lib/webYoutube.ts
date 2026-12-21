import type { YouTubeResult } from '@himig-karaoke/shared';

const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
];

const KARAOKE_POS_RE = /\b(karaoke|videoke|minus[\s-]?one|instrumental|sing[\s-]?along|no\s*vocals|backing\s*track|karafun|sing\s*king|atomic\s*karaoke|goldenkeys|star\s*mic)\b/i;
const KARAOKE_NEG_RE = /\b(official\s*(music\s*)?video|official\s*audio|vevo|reaction|live\s+at|teaser|trailer|shorts|cover)\b/i;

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

function rankKaraoke(items: YouTubeResult[], strictOnly: boolean): YouTubeResult[] {
  const scored = items.map((item) => {
    const hit = KARAOKE_POS_RE.test(`${item.title} ${item.channel}`);
    const neg = KARAOKE_NEG_RE.test(`${item.title} ${item.channel}`);
    const score = (hit ? 3 : 0) - (neg && !hit ? 4 : 0);
    return { item, score, hit };
  });
  const filtered = strictOnly ? scored.filter((s) => s.hit) : scored;
  return filtered.sort((a, b) => b.score - a.score).map((s) => s.item);
}

async function fetchPiped(query: string): Promise<YouTubeResult[]> {
  for (const base of PIPED_INSTANCES) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(
        `${base}/search?q=${encodeURIComponent(query)}&filter=videos`,
        { signal: controller.signal },
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        items?: Array<{
          url?: string;
          title?: string;
          uploaderName?: string;
          duration?: number;
          thumbnail?: string;
          type?: string;
        }>;
      };
      const items = (data.items ?? [])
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
      if (items.length > 0) return items;
    } catch {
      // try next instance
    } finally {
      window.clearTimeout(timer);
    }
  }
  return [];
}

export async function searchYouTubeBrowser(
  rawQuery: string,
  karaokeOnly: boolean,
): Promise<{ results: YouTubeResult[]; fallbackUrl: string | null; filteredOutCount: number }> {
  const clean = rawQuery.trim();
  if (!clean) return { results: [], fallbackUrl: null, filteredOutCount: 0 };

  const alreadyHas = /\bkaraoke\b/i.test(clean);
  const primaryQuery = karaokeOnly && !alreadyHas ? `${clean} karaoke instrumental` : clean;
  const fallbackUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(primaryQuery)}`;

  let raw = await fetchPiped(primaryQuery);
  if (karaokeOnly && rankKaraoke(raw, true).length < 3) {
    const extra = await fetchPiped(`${clean} videoke`);
    const seen = new Set(raw.map((r) => r.videoId));
    raw = [...raw, ...extra.filter((r) => !seen.has(r.videoId))];
  }

  const ranked = rankKaraoke(raw, karaokeOnly).slice(0, 14);
  return {
    results: ranked,
    fallbackUrl,
    filteredOutCount: Math.max(0, raw.length - ranked.length),
  };
}
