export const PRELOAD_RELOAD_KEY = 'himig_preload_reloaded_v1';
export const PRELOAD_RELOAD_WINDOW_MS = 60_000;

export interface PreloadGuardStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Allows at most one automatic reload per window on `vite:preloadError`
 * so persistent chunk failures never cause an infinite reload loop.
 * Fails closed when sessionStorage is unavailable or throws.
 */
export function shouldReloadOnPreloadError(
  storage: PreloadGuardStorage | null | undefined,
  now = Date.now(),
  windowMs = PRELOAD_RELOAD_WINDOW_MS,
): boolean {
  if (!storage) return false;
  try {
    const raw = storage.getItem(PRELOAD_RELOAD_KEY);
    if (raw) {
      const lastAt = Number(raw);
      if (Number.isFinite(lastAt) && now - lastAt < windowMs) {
        return false;
      }
    }
    storage.setItem(PRELOAD_RELOAD_KEY, String(now));
    return true;
  } catch {
    return false;
  }
}
