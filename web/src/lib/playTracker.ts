/**
 * Valid-play threshold calculator & per-playback tracker.
 * Prevents queue clicks, quick skips, and broken embeds from inflating play counts
 * or triggering the 3x-play auto-cache engine.
 */
export function computeValidPlayThresholdSec(durationSec: number | null | undefined): number {
  if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec <= 0) {
    return 30;
  }
  return Math.min(durationSec * 0.85, Math.max(30, durationSec * 0.5));
}

export class ValidPlayTracker {
  private readonly countedIds = new Set<string>();
  private readonly blockedIds = new Set<string>();

  recordProgress(itemId: string, currentSec: number, durationSec: number | null | undefined): boolean {
    if (!itemId || this.countedIds.has(itemId) || this.blockedIds.has(itemId)) return false;
    if (!Number.isFinite(currentSec) || currentSec < 0) return false;
    const threshold = computeValidPlayThresholdSec(durationSec);
    if (currentSec >= threshold) {
      this.countedIds.add(itemId);
      return true;
    }
    return false;
  }

  recordNaturalEnd(itemId: string): boolean {
    if (!itemId || this.countedIds.has(itemId) || this.blockedIds.has(itemId)) return false;
    this.countedIds.add(itemId);
    return true;
  }

  markFailedOrSkipped(itemId: string): void {
    if (!itemId) return;
    this.blockedIds.add(itemId);
  }

  isCounted(itemId: string): boolean {
    return this.countedIds.has(itemId);
  }

  reset(): void {
    this.countedIds.clear();
    this.blockedIds.clear();
  }
}
