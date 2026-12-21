import { describe, expect, it } from 'vitest';
import { ValidPlayTracker, computeValidPlayThresholdSec } from '../playTracker';

describe('playTracker', () => {
  it('computes valid-play thresholds for normal, short, and unknown durations', () => {
    expect(computeValidPlayThresholdSec(210)).toBe(105); // 50% of 3:30
    expect(computeValidPlayThresholdSec(50)).toBe(30); // max(30, 25) = 30
    expect(computeValidPlayThresholdSec(20)).toBeCloseTo(17, 5); // 85% of 20s short clip
    expect(computeValidPlayThresholdSec(null)).toBe(30);
    expect(computeValidPlayThresholdSec(0)).toBe(30);
  });

  it('rejects early skips and counts valid progress at most once per itemId', () => {
    const tracker = new ValidPlayTracker();

    // Skipped at 25s of a 200s song (needs 100s)
    expect(tracker.recordProgress('item_a', 25, 200)).toBe(false);
    expect(tracker.isCounted('item_a')).toBe(false);

    // Crosses 100s threshold -> true once
    expect(tracker.recordProgress('item_a', 100, 200)).toBe(true);
    expect(tracker.isCounted('item_a')).toBe(true);
    expect(tracker.recordProgress('item_a', 150, 200)).toBe(false);
    expect(tracker.recordNaturalEnd('item_a')).toBe(false);
  });

  it('counts short clips on 85% progress or natural end, and blocks failed/skipped items', () => {
    const tracker = new ValidPlayTracker();

    expect(tracker.recordProgress('short_1', 16, 20)).toBe(false);
    expect(tracker.recordProgress('short_1', 17, 20)).toBe(true);

    // Natural end counts even if progress didn't emit final tick
    expect(tracker.recordNaturalEnd('short_2')).toBe(true);
    expect(tracker.recordNaturalEnd('short_2')).toBe(false);

    // Failed or skipped track cannot count afterwards
    tracker.markFailedOrSkipped('bad_1');
    expect(tracker.recordProgress('bad_1', 180, 200)).toBe(false);
    expect(tracker.recordNaturalEnd('bad_1')).toBe(false);
  });
});
