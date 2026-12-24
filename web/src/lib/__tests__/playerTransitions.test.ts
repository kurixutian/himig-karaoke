import { describe, expect, it, vi } from 'vitest';
import { fadeVolume, getSkipIntroTarget, parseIntroEnd } from '../playerTransitions';

describe('player transition helpers', () => {
  it('parses active intro segments and ignores unrelated segments', () => {
    expect(parseIntroEnd([{ category: 'sponsor', segment: [0, 30] }, { category: 'intro', segment: [5, 24] }], 10)).toBe(24);
    expect(parseIntroEnd([], 10)).toBeNull();
  });
  it('uses SponsorBlock when available and a safe 15 second fallback otherwise', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify([{ category: 'intro', segment: [0, 22] }]), { status: 200 }));
    expect(await getSkipIntroTarget('abcdefghijk', 5, 200, fetcher)).toBe(22);
    expect(await getSkipIntroTarget('abcdefghijk', 5, 200, vi.fn(async () => { throw new Error('offline'); }))).toBe(20);
  });
  it('clamps volume fade values and interpolation progress', () => {
    expect(fadeVolume(1, 0, 0.5)).toBe(0.5);
    expect(fadeVolume(0, 1, 2)).toBe(1);
  });
});
