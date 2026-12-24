import { describe, expect, it } from 'vitest';
import { REACTION_MIN_INTERVAL_MS } from '@himig-karaoke/shared';
import { extractRoomCodeFromQr } from '../../components/QrScannerSheet';
import { applyHostIncomingMessage } from '../hostRoomActions';
import {
  REACTION_COOLDOWN_MS,
  createInitialStandaloneState,
  sanitizeStateForBroadcast,
  type StandaloneTrack,
} from '../webKaraoke';

const makeTrack = (id: string, ownerClientId: string, extra?: Partial<StandaloneTrack>): StandaloneTrack => ({
  id,
  source: 'youtube',
  title: `Track ${id}`,
  subtitle: 'Karaoke',
  singerName: ownerClientId,
  ownerClientId,
  reservedByUid: ownerClientId,
  videoId: 'abcdefghijk',
  isVideo: true,
  durationSec: 180,
  addedAt: 1000,
  ...extra,
});

describe('QR parsing and P2P permissions', () => {
  it('extracts room codes from raw strings and QR URLs', () => {
    expect(extractRoomCodeFromQr('k7m2p')).toBe('K7M2P');
    expect(extractRoomCodeFromQr('https://kurixutian.github.io/himig-karaoke/remote?code=ab23c')).toBe('AB23C');
    expect(extractRoomCodeFromQr('https://example.com/no-code')).toBeNull();
    expect(extractRoomCodeFromQr('ab')).toBeNull();
  });

  it('standardizes reaction cooldown to shared REACTION_MIN_INTERVAL_MS (1500ms)', () => {
    expect(REACTION_MIN_INTERVAL_MS).toBe(1500);
    expect(REACTION_COOLDOWN_MS).toBe(1500);
  });

  it('enforces own-song rules when partyMode is false', () => {
    const state = {
      ...createInitialStandaloneState('K7M2P'),
      partyMode: false,
      current: makeTrack('cur', 'peerA'),
      queue: [makeTrack('q1', 'peerA'), makeTrack('q2', 'peerB')],
    };
    const rx = new Map<string, number>();

    // peerA cannot remove or move peerB's track
    expect(applyHostIncomingMessage(state, { type: 'remove', id: 'q2' }, 'peerA', rx).deniedReason).toBeTruthy();
    expect(applyHostIncomingMessage(state, { type: 'move', id: 'q2', dir: -1 }, 'peerA', rx).deniedReason).toBeTruthy();

    // peerA can remove and move their own track
    const removed = applyHostIncomingMessage(state, { type: 'remove', id: 'q1' }, 'peerA', rx);
    expect(removed.nextState?.queue.map((t) => t.id)).toEqual(['q2']);
    const moved = applyHostIncomingMessage(state, { type: 'move', id: 'q1', dir: 1 }, 'peerA', rx);
    expect(moved.nextState?.queue.map((t) => t.id)).toEqual(['q2', 'q1']);

    // peerB cannot skip peerA's active track, but peerA and host can
    expect(applyHostIncomingMessage(state, { type: 'cmd', command: 'skip' }, 'peerB', rx).deniedReason).toBeTruthy();
    expect(applyHostIncomingMessage(state, { type: 'cmd', command: 'skip' }, 'peerA', rx).changed).toBe(true);
    expect(applyHostIncomingMessage(state, { type: 'cmd', command: 'skip' }, 'host', rx).changed).toBe(true);

    // Only host can finish the active track via 'ended'
    expect(applyHostIncomingMessage(state, { type: 'cmd', command: 'ended' }, 'peerA', rx).deniedReason).toBeTruthy();
    expect(applyHostIncomingMessage(state, { type: 'cmd', command: 'ended' }, 'host', rx).changed).toBe(true);
  });

  it('keeps delete ownership in Party Mode and strips blob URLs on broadcast', () => {
    const state = {
      ...createInitialStandaloneState('K7M2P'),
      partyMode: true,
      current: makeTrack('loc', 'host', { source: 'local', objectUrl: 'blob:http://local/abc' }),
      queue: [makeTrack('q1', 'peerA'), makeTrack('q2', 'peerB', { source: 'local', objectUrl: 'blob:http://local/def' })],
    };
    const rx = new Map<string, number>();

    expect(applyHostIncomingMessage(state, { type: 'remove', id: 'q2' }, 'peerA', rx).deniedReason).toBeTruthy();
    expect(applyHostIncomingMessage(state, { type: 'remove', id: 'q2' }, 'host', rx).nextState?.queue).toHaveLength(1);
    expect(applyHostIncomingMessage(state, { type: 'cmd', command: 'skip' }, 'peerB', rx).changed).toBe(true);

    const safe = sanitizeStateForBroadcast(state);
    expect(safe.current?.objectUrl).toBeUndefined();
    expect(safe.queue[1].objectUrl).toBeUndefined();
  });

  it('rate-limits guest reactions using the 1500ms cooldown', () => {
    const state = createInitialStandaloneState('K7M2P');
    const rx = new Map<string, number>();
    const first = applyHostIncomingMessage(state, { type: 'send_reaction', kind: 'clap', singerName: 'Ana' }, 'peerA', rx, 1000);
    const spam = applyHostIncomingMessage(state, { type: 'send_reaction', kind: 'fire', singerName: 'Ana' }, 'peerA', rx, 2000);
    const allowed = applyHostIncomingMessage(state, { type: 'send_reaction', kind: 'heart', singerName: 'Ana' }, 'peerA', rx, 2500);
    expect(first.broadcastReaction).toBeDefined();
    expect(spam.broadcastReaction).toBeUndefined();
    expect(allowed.broadcastReaction).toBeDefined();
  });
});
