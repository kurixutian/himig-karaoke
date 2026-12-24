import { describe, expect, it } from 'vitest';
import { allowReaction, capVisibleReactions, GUEST_REACTION_COOLDOWN_MS, isNextTrackForGuest } from '../roomNotifications';

describe('room notification guards', () => {
  it('enforces guest reaction cooldown and caps floating reactions', () => {
    expect(allowReaction(1000, 2199)).toBe(false);
    expect(allowReaction(1000, 2200)).toBe(true);
    expect(GUEST_REACTION_COOLDOWN_MS).toBe(1200);
    expect(capVisibleReactions(Array.from({ length: 30 }, (_, i) => i))).toHaveLength(25);
    expect(capVisibleReactions(Array.from({ length: 30 }, (_, i) => i))[0]).toBe(5);
  });
  it('alerts the guest only when their queued song becomes current', () => {
    expect(isNextTrackForGuest([{ id: 'a', ownerClientId: 'u1' }], 'a', 'u1')).toBe(true);
    expect(isNextTrackForGuest([{ id: 'a', ownerClientId: 'u2' }], 'a', 'u1')).toBe(false);
    expect(isNextTrackForGuest([{ id: 'a', ownerClientId: 'u1' }], null, 'u1')).toBe(false);
  });
});
