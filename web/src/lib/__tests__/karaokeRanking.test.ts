import { describe, expect, it } from 'vitest';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { appendDeduplicated, karaokeSuggestions, rankKaraokeResults, scoreKaraokeResult } from '../karaokeRanking';

const item = (videoId: string, title: string, durationSec: number | null, channel = 'Artist'): YouTubeResult => ({ id: videoId, videoId, source: 'youtube', title, durationSec, channel, thumbnailUrl: '' });

describe('karaoke ranking and pagination', () => {
  it('boosts karaoke/instrumental with reasonable song length and match', () => {
    const karaoke = item('a', 'Artist Song Karaoke Lyrics', 210, 'Artist');
    const official = item('b', 'Artist Song Official Music Video', 210, 'Artist');
    expect(scoreKaraokeResult(karaoke, 'artist song')).toBeGreaterThan(scoreKaraokeResult(official, 'artist song'));
    expect(rankKaraokeResults([official, karaoke], 'artist song')[0].videoId).toBe('a');
  });
  it('demotes Shorts, official videos, live clips, reactions, and compilations', () => {
    const clean = item('clean', 'Song Karaoke', 220);
    for (const bad of [item('short', 'Song karaoke short', 40), item('mv', 'Song Official Music Video', 220), item('live', 'Live concert full set', 220), item('comp', '1 hour karaoke compilation', 4000)]) {
      expect(scoreKaraokeResult(clean)).toBeGreaterThan(scoreKaraokeResult(bad));
    }
  });
  it('personalizes for favorite artists and frequently sung titles', () => {
    const a = item('a', 'Ballad karaoke', 210, 'My Favorite Artist');
    const b = item('b', 'Ballad karaoke', 210, 'Other Artist');
    expect(rankKaraokeResults([b, a], '', ['My Favorite Artist'], [''])[0].videoId).toBe('a');
    expect(scoreKaraokeResult(item('c', 'Often Sung Song Karaoke', 210), '', [], ['Often Sung Song']))
      .toBeGreaterThan(scoreKaraokeResult(item('d', 'Other Karaoke', 210)));
  });
  it('appends next pages without duplicate IDs and composes karaoke suggestions once', () => {
    expect(appendDeduplicated([item('a', 'a', 100)], [item('a', 'dup', 100), item('b', 'b', 100)], (x) => x.videoId).map((x) => x.videoId)).toEqual(['a', 'b']);
    expect(karaokeSuggestions('Adele Hello')).toContain('Adele Hello karaoke');
    expect(karaokeSuggestions('Adele karaoke')).toEqual(['Adele karaoke']);
  });
});
