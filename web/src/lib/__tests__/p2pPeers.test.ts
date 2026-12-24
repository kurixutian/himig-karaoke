import { describe, expect, it, vi } from 'vitest';
import { canJoinBeforePresence, getRejoinableRoomCode, isRoomFull } from '../p2pPeers';

describe('guest capacity pre-check', () => {
  it('rejects at capacity and accepts below capacity or unlimited rooms', () => {
    expect(isRoomFull(2, 2)).toBe(true);
    expect(isRoomFull(1, 2)).toBe(false);
    expect(isRoomFull(100, null)).toBe(false);
  });
  it('checks guest limit before presence write, excluding the same uid on reconnect', () => {
    expect(canJoinBeforePresence(['existing'], 'new', 1)).toBe(false);
    expect(canJoinBeforePresence(['new'], 'new', 1)).toBe(true);
  });
  it('returns a normalized saved room only when the room is still active', async () => {
    const active = vi.fn(async (code: string) => code === 'ABCDE');
    await expect(getRejoinableRoomCode(' abcde ', active)).resolves.toBe('ABCDE');
    await expect(getRejoinableRoomCode('ABCD', async () => false)).resolves.toBe('');
    expect(active).toHaveBeenCalledWith('ABCDE');
  });
});
