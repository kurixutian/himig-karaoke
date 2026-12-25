import { REACTION_MIN_INTERVAL_MS } from '@himig-karaoke/shared';

export const MAX_VISIBLE_REACTIONS = 25;
export const GUEST_REACTION_COOLDOWN_MS = REACTION_MIN_INTERVAL_MS;
export const REACTION_DISPLAY_DURATION_MS = 3600;

export function allowReaction(lastSentAt: number, now = Date.now(), cooldownMs = GUEST_REACTION_COOLDOWN_MS): boolean {
  return now - lastSentAt >= cooldownMs;
}

export function capVisibleReactions<T>(items: T[], limit = MAX_VISIBLE_REACTIONS): T[] {
  return items.slice(-limit);
}

export function isNextTrackForGuest(
  previousQueue: Array<{ id: string; ownerClientId: string; reservedByUid?: string }>,
  nextQueue: Array<{ id: string; ownerClientId: string; reservedByUid?: string }>,
  guestUid: string,
): boolean {
  const nextFirst = nextQueue[0];
  if (!nextFirst) return false;
  const owner = nextFirst.reservedByUid ?? nextFirst.ownerClientId;
  if (owner !== guestUid) return false;
  return previousQueue[0]?.id !== nextFirst.id;
}
