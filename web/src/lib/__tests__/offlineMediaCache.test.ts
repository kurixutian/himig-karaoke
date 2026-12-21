import { describe, expect, it } from 'vitest';
import { selectLruEvictions } from '../offlineMediaCache';

describe('offlineMediaCache LRU eviction', () => {
  it('returns no evictions when incoming blob fits within maxBytes', () => {
    const entries = [
      { key: 'a', sizeBytes: 40, lastAccessedAt: 100 },
      { key: 'b', sizeBytes: 30, lastAccessedAt: 200 },
    ];
    expect(selectLruEvictions(entries, 30, 100)).toEqual([]);
  });

  it('evicts oldest-accessed entries first until incoming blob fits', () => {
    const entries = [
      { key: 'newest', sizeBytes: 40, lastAccessedAt: 300 },
      { key: 'oldest', sizeBytes: 35, lastAccessedAt: 100 },
      { key: 'middle', sizeBytes: 35, lastAccessedAt: 200 },
    ];
    // Total is 110; need to fit +40 inside 100 => must evict >=50 bytes => oldest (35) + middle (35)
    expect(selectLruEvictions(entries, 40, 100)).toEqual(['oldest', 'middle']);
  });

  it('stops evicting once enough space is freed', () => {
    const entries = [
      { key: 'a', sizeBytes: 50, lastAccessedAt: 10 },
      { key: 'b', sizeBytes: 50, lastAccessedAt: 20 },
    ];
    // Total 100, incoming 40, max 100 => evicting 'a' (50) leaves 50+40=90 <= 100
    expect(selectLruEvictions(entries, 40, 100)).toEqual(['a']);
  });
});
