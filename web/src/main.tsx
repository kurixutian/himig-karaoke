import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyAmoled, applyTheme, loadAmoled, loadTheme } from './hooks/useTheme';
import './styles/base.css';
import './styles/remote-layout.css';
import './styles/remote-playback.css';
import './styles/remote-search.css';
import './styles/remote-sheets.css';
import './styles/remote-insights.css';
import './styles/tv.css';
import './styles/player.css';
import './styles/player-hud.css';
import './styles/milestone3.css';

let preloadReloaded = false;
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  if (preloadReloaded) return;
  preloadReloaded = true;
  window.location.reload();
});

applyTheme(loadTheme());
applyAmoled(loadAmoled());

if ('serviceWorker' in navigator && window.location.protocol === 'https:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined);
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
