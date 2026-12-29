import { afterEach, describe, expect, it, vi } from 'vitest';
import { isStandalonePwa, requestImmersiveFullscreen } from '../pwaFullscreen';

function mockWindow(opts: { standalone?: boolean; fullscreen?: boolean; iosStandalone?: boolean }): Window {
  return {
    matchMedia: (query: string) => ({
      matches:
        (query === '(display-mode: standalone)' && Boolean(opts.standalone)) ||
        (query === '(display-mode: fullscreen)' && Boolean(opts.fullscreen)),
    }),
    navigator: { standalone: opts.iosStandalone },
  } as unknown as Window;
}

describe('pwaFullscreen', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects standalone, fullscreen, and iOS standalone PWA modes', () => {
    expect(isStandalonePwa(mockWindow({ standalone: true }))).toBe(true);
    expect(isStandalonePwa(mockWindow({ fullscreen: true }))).toBe(true);
    expect(isStandalonePwa(mockWindow({ iosStandalone: true }))).toBe(true);
    expect(isStandalonePwa(mockWindow({}))).toBe(false);
  });

  it('requests immersive fullscreen with navigationUI hide', async () => {
    const requestFullscreen = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('document', { fullscreenElement: null, documentElement: { requestFullscreen } });

    const ok = await requestImmersiveFullscreen();
    expect(ok).toBe(true);
    expect(requestFullscreen).toHaveBeenCalledWith({ navigationUI: 'hide' });
  });

  it('falls back to no-arg requestFullscreen if options throw', async () => {
    const requestFullscreen = vi.fn().mockImplementation((opts?: FullscreenOptions) => {
      if (opts) throw new TypeError('unsupported option');
      return Promise.resolve();
    });
    vi.stubGlobal('document', { fullscreenElement: null, documentElement: { requestFullscreen } });

    const ok = await requestImmersiveFullscreen();
    expect(ok).toBe(true);
    expect(requestFullscreen).toHaveBeenNthCalledWith(1, { navigationUI: 'hide' });
    expect(requestFullscreen).toHaveBeenNthCalledWith(2);
  });
});
