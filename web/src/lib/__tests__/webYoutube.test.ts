import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  extractYouTubeVideoId,
  fetchPiped,
  filterBlockedVideos,
  isEmbedRiskChannel,
  isKaraokeTrack,
  markVideoIdBlocked,
  rankKaraoke,
  resetPipedCooldowns,
} from '../webYoutube';

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('webYoutube', () => {
  beforeEach(() => {
    resetPipedCooldowns();
  });

  it('extracts YouTube video IDs from raw IDs and common URL formats', () => {
    expect(extractYouTubeVideoId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://youtu.be/dQw4w9WgXcQ?t=12')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/embed/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    expect(extractYouTubeVideoId('not-a-valid-video')).toBeNull();
  });

  it('classifies karaoke tracks accurately', () => {
    expect(isKaraokeTrack('Dahil Ikaw Karaoke Instrumental', 'Atomic Karaoke')).toBe(true);
    expect(isKaraokeTrack('Truefaith - Dahil Ikaw (Official Music Video)', 'polyeastrecords')).toBe(false);
    expect(isKaraokeTrack('My Song (Cover)', 'Random Singer')).toBe(false);
  });

  it('races Piped instances in parallel, aborts losers, and skips cooled-down failures', async () => {
    let clock = 1_000;
    const calls: string[] = [];
    const abortedSignals: boolean[] = [];

    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(url);
      if (url.startsWith('https://slow.example')) {
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            abortedSignals.push(true);
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      }
      if (url.startsWith('https://down.example')) {
        return makeJsonResponse({ error: 'boom' }, 503);
      }
      return makeJsonResponse({
        items: [
          {
            type: 'stream',
            url: '/watch?v=abcdefghijk',
            title: 'Test Song Karaoke',
            uploaderName: 'Sing King',
            duration: 210,
          },
        ],
      });
    });

    const first = await fetchPiped('test song', {
      instances: ['https://slow.example', 'https://down.example', 'https://fast.example'],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      timeoutMs: 2000,
      cooldownMs: 60_000,
      now: () => clock,
    });

    expect(first).toHaveLength(1);
    expect(first[0].videoId).toBe('abcdefghijk');
    expect(calls).toHaveLength(3);
    expect(abortedSignals.length).toBeGreaterThanOrEqual(1);

    // Next call inside 60s cooldown should skip down.example completely.
    calls.length = 0;
    const second = await fetchPiped('second song', {
      instances: ['https://down.example', 'https://fast.example'],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      timeoutMs: 2000,
      cooldownMs: 60_000,
      now: () => clock + 10_000,
    });
    expect(second).toHaveLength(1);
    expect(calls).toEqual(['https://fast.example/search?q=second%20song&filter=videos']);

    // After cooldown expires, down.example is retried again.
    clock += 65_000;
    calls.length = 0;
    await fetchPiped('third song', {
      instances: ['https://down.example', 'https://fast.example'],
      fetchImpl: fetchImpl as unknown as typeof fetch,
      timeoutMs: 2000,
      cooldownMs: 60_000,
      now: () => clock,
    });
    expect(calls).toHaveLength(2);
  });

  it('persists blocked video IDs and filters them from results', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    });
    try {
      markVideoIdBlocked('blocked1234');
      const items = [
        { id: 'yt_blocked1234', videoId: 'blocked1234', source: 'youtube' as const, title: 'Blocked', channel: 'Sing King', durationSec: 200, thumbnailUrl: '' },
        { id: 'yt_allowed1234', videoId: 'allowed1234', source: 'youtube' as const, title: 'Allowed', channel: 'Karaoke', durationSec: 200, thumbnailUrl: '' },
      ];
      expect(filterBlockedVideos(items).map((i) => i.videoId)).toEqual(['allowed1234']);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('hides known embed-blocked channels when clean karaoke results exist', () => {
    expect(isEmbedRiskChannel('Sing King')).toBe(true);
    expect(isEmbedRiskChannel('KaraFun Karaoke')).toBe(true);
    expect(isEmbedRiskChannel('NeYoVEVO')).toBe(true);
    expect(isEmbedRiskChannel('Atomic Karaoke')).toBe(false);

    const mixed = [
      { id: 'yt_11111111111', videoId: '11111111111', source: 'youtube' as const, title: 'So Sick (Karaoke Version)', channel: 'Sing King', durationSec: 231, thumbnailUrl: '' },
      { id: 'yt_22222222222', videoId: '22222222222', source: 'youtube' as const, title: 'So Sick Karaoke', channel: 'CoversPH', durationSec: 230, thumbnailUrl: '' },
    ];
    expect(rankKaraoke(mixed, true).map((i) => i.channel)).toEqual(['CoversPH']);

    // Falls back if only risky channels matched.
    expect(rankKaraoke([mixed[0]], true).map((i) => i.channel)).toEqual(['Sing King']);
  });
});
