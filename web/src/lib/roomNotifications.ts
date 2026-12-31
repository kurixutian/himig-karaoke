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

export interface TrackSummaryRef {
  id: string;
  title: string;
  singerName: string;
  reservedByName?: string;
}

export interface ReserveNotification {
  actor: string;
  title: string;
  message: string;
}

export function formatReserveToast(actor: string, title: string): ReserveNotification {
  const cleanActor = actor.trim() || 'Guest';
  const cleanTitle = title.trim() || 'Song';
  return {
    actor: cleanActor,
    title: cleanTitle,
    message: `${cleanActor} reserved ${cleanTitle}`,
  };
}

export function findNewlyReservedTracks(
  prevTracks: TrackSummaryRef[],
  nextTracks: TrackSummaryRef[],
): ReserveNotification[] {
  const prevIds = new Set(prevTracks.map((t) => t.id));
  const added: ReserveNotification[] = [];
  for (const track of nextTracks) {
    if (!track.id || prevIds.has(track.id)) continue;
    prevIds.add(track.id);
    added.push(formatReserveToast(track.reservedByName ?? track.singerName, track.title));
  }
  return added;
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

export function isCurrentTrackForGuest(
  previousCurrent: { id: string; ownerClientId: string; reservedByUid?: string } | null | undefined,
  nextCurrent: { id: string; ownerClientId: string; reservedByUid?: string } | null | undefined,
  guestUid: string,
): boolean {
  if (!nextCurrent || !guestUid) return false;
  const owner = nextCurrent.reservedByUid ?? nextCurrent.ownerClientId;
  if (owner !== guestUid) return false;
  return previousCurrent?.id !== nextCurrent.id;
}

export function estimateQueueWaitSec(
  queue: Array<{ durationSec?: number | null }>,
  index: number,
  currentRemainingSec = 0,
): number {
  let total = Math.max(0, currentRemainingSec);
  const limit = Math.min(index, queue.length);
  for (let i = 0; i < limit; i++) {
    const dur = queue[i]?.durationSec;
    total += typeof dur === 'number' && Number.isFinite(dur) && dur > 0 ? dur : 225;
  }
  return total;
}
