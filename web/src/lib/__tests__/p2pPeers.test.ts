import { describe, expect, it, vi } from 'vitest';
import { canJoinBeforePresence, getRejoinableRoomCode, isRoomFull, normalizeStandaloneState } from '../p2pPeers';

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
  it('normalizes Firebase object-maps for history, playedKeys, and playedHistory', () => {
    const normalized = normalizeStandaloneState({
      roomCode: 'ABCDE',
      queue: { '0': { id: 'q1' } },
      history: { '0': { trackId: 'yt_12345678901', title: 'Done' } },
      playedKeys: { '0': 'v:12345678901', '1': 42 },
      playedHistory: { '0': 'song one' },
    }, 'FALLBACK');
    expect(normalized.queue).toHaveLength(1);
    expect(normalized.history).toHaveLength(1);
    expect(normalized.playedKeys).toEqual(['v:12345678901']);
    expect(normalized.playedHistory).toEqual(['song one']);
  });
});
