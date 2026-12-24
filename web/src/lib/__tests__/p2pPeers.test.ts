import { describe, expect, it } from 'vitest';
import { isRoomFull } from '../p2pPeers';

describe('guest capacity pre-check', () => {
  it('rejects at capacity and accepts below capacity or unlimited rooms', () => {
    expect(isRoomFull(2, 2)).toBe(true);
    expect(isRoomFull(1, 2)).toBe(false);
    expect(isRoomFull(100, null)).toBe(false);
  });
});
