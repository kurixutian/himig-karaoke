interface FullscreenDocument extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

interface FullscreenElement extends Element {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface StandaloneNavigator extends Navigator {
  standalone?: boolean;
}

export function isStandalonePwa(win: Window = window): boolean {
  const nav = win.navigator as StandaloneNavigator | undefined;
  return Boolean(
    win.matchMedia?.('(display-mode: standalone)').matches ||
      win.matchMedia?.('(display-mode: fullscreen)').matches ||
      nav?.standalone,
  );
}

export async function requestImmersiveFullscreen(target?: Element | null): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const doc = document as FullscreenDocument;
  if (doc.fullscreenElement || doc.webkitFullscreenElement) return true;

  const el = (target ?? doc.documentElement) as FullscreenElement | null;
  if (!el) return false;

  if (typeof el.requestFullscreen === 'function') {
    try {
      await el.requestFullscreen({ navigationUI: 'hide' });
      return true;
    } catch {
      try {
        await el.requestFullscreen();
        return true;
      } catch {
        return false;
      }
    }
  }

  if (typeof el.webkitRequestFullscreen === 'function') {
    try {
      await el.webkitRequestFullscreen();
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

export async function exitImmersiveFullscreen(): Promise<void> {
  if (typeof document === 'undefined') return;
  const doc = document as FullscreenDocument;
  if (!doc.fullscreenElement && !doc.webkitFullscreenElement) return;
  try {
    if (typeof doc.exitFullscreen === 'function') await doc.exitFullscreen();
    else await doc.webkitExitFullscreen?.();
  } catch {
    // ignore fullscreen exit errors
  }
}

export function installPwaAutoFullscreen(): () => void {
  if (typeof window === 'undefined' || !isStandalonePwa(window)) {
    return () => undefined;
  }

  let attempted = false;
  const onFirstGesture = () => {
    if (attempted) return;
    attempted = true;
    cleanup();
    void requestImmersiveFullscreen(document.documentElement);
  };

  const cleanup = () => {
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('click', onFirstGesture, true);
  };

  window.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
  window.addEventListener('click', onFirstGesture, { capture: true, passive: true });
  return cleanup;
}
