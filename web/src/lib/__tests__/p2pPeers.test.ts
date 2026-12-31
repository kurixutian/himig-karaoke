import { describe, expect, it, vi } from 'vitest';
import { addTrackToHostState, advanceHostState, applyHostIncomingMessage } from '../hostRoomActions';
import { canJoinBeforePresence, getRejoinableRoomCode, isRoomFull, normalizeStandaloneState } from '../p2pPeers';
import { estimateQueueWaitSec } from '../roomNotifications';
import { createInitialStandaloneState, type StandaloneTrack } from '../webKaraoke';

const makeTrack = (id: string, ownerClientId = 'host', durationSec: number | null = 180): StandaloneTrack => ({
  id,
  source: 'youtube',
  title: `Song ${id}`,
  subtitle: 'Artist',
  singerName: ownerClientId,
  ownerClientId,
  reservedByUid: ownerClientId,
  videoId: `vid_${id}`,
  isVideo: true,
  durationSec,
  addedAt: 1,
});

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
  it('normalizes roomLocked and valid guest records from RTDB snapshots', () => {
    const normalized = normalizeStandaloneState({
      roomCode: 'ABCDE',
      roomLocked: true,
      guests: {
        a: { uid: 'u1', name: '  Mia  ', avatarId: 'mic', joinedAt: 50 },
        b: { uid: '', name: 'Skip' },
        c: { uid: 'u2', name: '', joinedAt: 'bad' },
      },
    }, 'FALLBACK');
    expect(normalized.roomLocked).toBe(true);
    expect(normalized.guests).toEqual([
      { uid: 'u1', name: 'Mia', avatarId: 'mic', joinedAt: 50 },
      { uid: 'u2', name: 'Guest', joinedAt: 0 },
    ]);
  });
});

describe('queue governance actions and wait estimate', () => {
  it('preserves positive finite durationSec on add_yt and nulls invalid values', () => {
    const base = createInitialStandaloneState('ABCDE');
    const ok = applyHostIncomingMessage(base, {
      type: 'add_yt',
      videoId: 'abc12345678',
      title: 'Valid',
      subtitle: 'Ch',
      singerName: 'Ana',
      durationSec: 215,
    }, 'u1', new Map());
    expect(ok.nextState?.current?.durationSec).toBe(215);

    const bad = applyHostIncomingMessage(base, {
      type: 'add_yt',
      videoId: 'xyz12345678',
      title: 'Invalid',
      subtitle: 'Ch',
      singerName: 'Ben',
      durationSec: -10,
    }, 'u1', new Map());
    expect(bad.nextState?.current?.durationSec).toBeNull();
  });

  it('handles move_top permissions and moves item to index 0', () => {
    const base = {
      ...createInitialStandaloneState('ABCDE'),
      queue: [makeTrack('a'), makeTrack('b'), makeTrack('c')],
    };
    const denied = applyHostIncomingMessage(base, { type: 'move_top', id: 'c' }, 'guest1', new Map());
    expect(denied.deniedReason).toBe('Only the host can prioritize songs (unless Party Mode is on).');

    const hostMove = applyHostIncomingMessage(base, { type: 'move_top', id: 'c' }, 'host', new Map());
    expect(hostMove.changed).toBe(true);
    expect(hostMove.nextState?.queue.map((t) => t.id)).toEqual(['c', 'a', 'b']);

    const partyMove = applyHostIncomingMessage({ ...base, partyMode: true }, { type: 'move_top', id: 'b' }, 'guest1', new Map());
    expect(partyMove.nextState?.queue.map((t) => t.id)).toEqual(['b', 'a', 'c']);
  });

  it('handles clear_queue as host only', () => {
    const base = {
      ...createInitialStandaloneState('ABCDE'),
      queue: [makeTrack('a'), makeTrack('b')],
    };
    expect(applyHostIncomingMessage(base, { type: 'clear_queue' }, 'guest1', new Map()).deniedReason).toBeTruthy();
    const cleared = applyHostIncomingMessage(base, { type: 'clear_queue' }, 'host', new Map());
    expect(cleared.changed).toBe(true);
    expect(cleared.nextState?.queue).toEqual([]);
  });

  it('handles shuffle_queue permissions and preserves queue items', () => {
    const base = {
      ...createInitialStandaloneState('ABCDE'),
      queue: [makeTrack('a'), makeTrack('b'), makeTrack('c'), makeTrack('d')],
    };
    expect(applyHostIncomingMessage(base, { type: 'shuffle_queue' }, 'guest1', new Map()).deniedReason).toBeTruthy();
    const shuffled = applyHostIncomingMessage({ ...base, partyMode: true }, { type: 'shuffle_queue' }, 'guest1', new Map());
    expect(shuffled.changed).toBe(true);
    expect(shuffled.nextState?.queue.map((t) => t.id).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('estimates queue wait time with 225s fallback for missing durations', () => {
    const queue = [{ durationSec: 180 }, { durationSec: null }, { durationSec: 0 }, { durationSec: 200 }];
    expect(estimateQueueWaitSec(queue, 0, 45)).toBe(45);
    expect(estimateQueueWaitSec(queue, 0, -5)).toBe(0);
    expect(estimateQueueWaitSec(queue, 1, 30)).toBe(210);
    expect(estimateQueueWaitSec(queue, 3, 10)).toBe(10 + 180 + 225 + 225);
  });

  it('respects autoPlayNext toggle on add and track advance (default true)', () => {
    expect(normalizeStandaloneState({}, 'ABCDE').autoPlayNext).toBe(true);
    expect(normalizeStandaloneState({ autoPlayNext: false }, 'ABCDE').autoPlayNext).toBe(false);

    const idleManual = { ...createInitialStandaloneState('ABCDE'), autoPlayNext: false };
    expect(addTrackToHostState(idleManual, makeTrack('t1')).isPlaying).toBe(false);
    expect(addTrackToHostState({ ...idleManual, autoPlayNext: true }, makeTrack('t1')).isPlaying).toBe(true);

    const playingManual = { ...idleManual, current: makeTrack('t1'), queue: [makeTrack('t2')], isPlaying: true };
    expect(advanceHostState(playingManual, false).nextState.isPlaying).toBe(false);
    expect(advanceHostState({ ...playingManual, autoPlayNext: true }, false).nextState.isPlaying).toBe(true);
  });
});
