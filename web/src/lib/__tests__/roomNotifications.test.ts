import { REACTION_MIN_INTERVAL_MS } from '@himig-karaoke/shared';
import { describe, expect, it } from 'vitest';
import {
  allowReaction,
  capVisibleReactions,
  GUEST_REACTION_COOLDOWN_MS,
  isNextTrackForGuest,
  REACTION_DISPLAY_DURATION_MS,
} from '../roomNotifications';

describe('room notification guards', () => {
  it('enforces guest reaction cooldown aligned with host and keeps DOM nodes alive for the full 3.5s animation', () => {
    expect(GUEST_REACTION_COOLDOWN_MS).toBe(REACTION_MIN_INTERVAL_MS);
    expect(REACTION_DISPLAY_DURATION_MS).toBeGreaterThanOrEqual(3500);
    expect(allowReaction(1000, 1000 + REACTION_MIN_INTERVAL_MS - 1)).toBe(false);
    expect(allowReaction(1000, 1000 + REACTION_MIN_INTERVAL_MS)).toBe(true);
    expect(capVisibleReactions(Array.from({ length: 30 }, (_, i) => i))).toHaveLength(25);
    expect(capVisibleReactions(Array.from({ length: 30 }, (_, i) => i))[0]).toBe(5);
  });
  it('alerts the guest when their song enters queue[0] (next in line)', () => {
    expect(isNextTrackForGuest([], [{ id: 'a', ownerClientId: 'u1', reservedByUid: 'u1' }], 'u1')).toBe(true);
    expect(isNextTrackForGuest([{ id: 'x', ownerClientId: 'u2' }], [{ id: 'a', ownerClientId: 'u1', reservedByUid: 'u1' }], 'u1')).toBe(true);
    expect(isNextTrackForGuest([{ id: 'a', ownerClientId: 'u1' }], [{ id: 'a', ownerClientId: 'u1' }], 'u1')).toBe(false);
    expect(isNextTrackForGuest([], [{ id: 'a', ownerClientId: 'u2', reservedByUid: 'u2' }], 'u1')).toBe(false);
    expect(isNextTrackForGuest([{ id: 'a', ownerClientId: 'u1' }], [], 'u1')).toBe(false);
  });
});
