import { describe, expect, it } from 'vitest';
import { fadeVolume } from '../playerTransitions';

describe('player transition helpers', () => {
  it('clamps volume fade values and interpolation progress', () => {
    expect(fadeVolume(1, 0, 0.5)).toBe(0.5);
    expect(fadeVolume(0, 1, 2)).toBe(1);
  });
});
