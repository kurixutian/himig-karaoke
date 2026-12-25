import { describe, expect, it } from 'vitest';
import {
  PRELOAD_RELOAD_KEY,
  PRELOAD_RELOAD_WINDOW_MS,
  shouldReloadOnPreloadError,
  type PreloadGuardStorage,
} from '../preloadGuard';

function createMemoryStorage(): PreloadGuardStorage {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('shouldReloadOnPreloadError', () => {
  it('reloads once per window and blocks repeat reload loops', () => {
    const storage = createMemoryStorage();
    expect(shouldReloadOnPreloadError(storage, 10_000)).toBe(true);
    expect(storage.getItem(PRELOAD_RELOAD_KEY)).toBe('10000');
    expect(shouldReloadOnPreloadError(storage, 10_500)).toBe(false);
    expect(shouldReloadOnPreloadError(storage, 10_000 + PRELOAD_RELOAD_WINDOW_MS - 1)).toBe(false);
    expect(shouldReloadOnPreloadError(storage, 10_000 + PRELOAD_RELOAD_WINDOW_MS)).toBe(true);
  });

  it('fails closed when storage is missing or throws', () => {
    expect(shouldReloadOnPreloadError(null, 1000)).toBe(false);
    expect(shouldReloadOnPreloadError(undefined, 1000)).toBe(false);
    const throwing: PreloadGuardStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(shouldReloadOnPreloadError(throwing, 1000)).toBe(false);
  });
});
