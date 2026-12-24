export interface SponsorSegment { segment: [number, number]; category?: string }

export function parseIntroEnd(payload: unknown, currentSec: number): number | null {
  if (!Array.isArray(payload)) return null;
  const segment = payload.find((item): item is SponsorSegment => {
    if (!item || typeof item !== 'object') return false;
    const value = item as SponsorSegment;
    return (value.category === 'intro' || value.category === 'music_offtopic') && Array.isArray(value.segment) && value.segment.length === 2
      && value.segment.every((n) => typeof n === 'number' && Number.isFinite(n))
      && value.segment[0] <= currentSec + 2 && value.segment[1] > currentSec;
  });
  return segment ? segment.segment[1] : null;
}

export async function getSkipIntroTarget(videoId: string, currentSec: number, durationSec: number, fetcher: typeof fetch = fetch): Promise<number> {
  const fallback = Math.min(Math.max(0, durationSec || currentSec + 15), currentSec + 15);
  if (!videoId || currentSec >= 60) return fallback;
  const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 1800);
  try {
    const response = await fetcher(`https://sponsor.ajay.app/api/skipSegments?videoID=${encodeURIComponent(videoId)}&categories=%5B%22intro%22%2C%22music_offtopic%22%5D`, { signal: controller.signal });
    if (!response.ok) return fallback;
    const target = parseIntroEnd(await response.json(), currentSec);
    return Math.min(Math.max(0, durationSec || target || fallback), target ?? fallback);
  } catch { return fallback; } finally { clearTimeout(timer); }
}

export function fadeVolume(from: number, to: number, progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  return Math.max(0, Math.min(1, from + (to - from) * t));
}
