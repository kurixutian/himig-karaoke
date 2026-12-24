export const MAX_VISIBLE_REACTIONS = 25;
export const GUEST_REACTION_COOLDOWN_MS = 1200;

export function allowReaction(lastSentAt: number, now = Date.now(), cooldownMs = GUEST_REACTION_COOLDOWN_MS): boolean {
  return now - lastSentAt >= cooldownMs;
}

export function capVisibleReactions<T>(items: T[], limit = MAX_VISIBLE_REACTIONS): T[] {
  return items.slice(-limit);
}

export function isNextTrackForGuest(previousQueue: Array<{ id: string; ownerClientId: string }>, nextCurrentId: string | null, guestUid: string): boolean {
  if (!nextCurrentId) return false;
  const previousFirst = previousQueue[0];
  return previousFirst?.id === nextCurrentId && previousFirst.ownerClientId === guestUid;
}
