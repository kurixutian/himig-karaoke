import type { YouTubeResult } from '@himig-karaoke/shared';

const PIPED_INSTANCES = [
  'https://api.piped.private.coffee',
  'https://pipedapi.kavin.rocks',
  'https://pipedapi.tokhmi.xyz',
];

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
  return `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
}

export async function searchYouTubeBrowser(
  rawQuery: string,
  appendKaraoke: boolean,
): Promise<{ results: YouTubeResult[]; fallbackUrl: string | null }> {
  const clean = rawQuery.trim();
  if (!clean) return { results: [], fallbackUrl: null };

  const alreadyHas = /\bkaraoke\b/i.test(clean);
  const query = appendKaraoke && !alreadyHas ? `${clean} karaoke` : clean;
  const fallbackUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;

  for (const base of PIPED_INSTANCES) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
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
        .filter((x): x is YouTubeResult => x !== null)
        .slice(0, 12);

      if (items.length > 0) {
        return { results: items, fallbackUrl };
      }
    } catch {
      // try next public instance
    } finally {
      window.clearTimeout(timer);
    }
  }

  return { results: [], fallbackUrl };
}
