import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyAmoled, applyTheme, loadAmoled, loadTheme } from './hooks/useTheme';
import { shouldReloadOnPreloadError } from './lib/preloadGuard';
import { installPwaAutoFullscreen } from './lib/pwaFullscreen';
import './styles/base.css';
import './styles/remote-layout.css';
import './styles/remote-playback.css';
import './styles/remote-search.css';
import './styles/remote-sheets.css';
import './styles/remote-insights.css';
import './styles/milestone3.css';
import './styles/tv.css';
import './styles/player.css';
import './styles/player-hud.css';

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  let storage: Storage | null = null;
  try {
    storage = window.sessionStorage;
  } catch {
    storage = null;
  }
  if (!shouldReloadOnPreloadError(storage)) return;
  window.location.reload();
});

applyTheme(loadTheme());
applyAmoled(loadAmoled());
installPwaAutoFullscreen();

if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloadedForWorker = false;
    if (hadController) {
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloadedForWorker) return;
        reloadedForWorker = true;
        window.location.reload();
      }, { once: true });
    }
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).catch(() => undefined);
  });
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
