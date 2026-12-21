import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyTheme, loadTheme } from './components/OnboardingSheet';
import './styles/base.css';
import './styles/remote.css';
import './styles/tv.css';
import './styles/player.css';
import './styles/milestone3.css';

applyTheme(loadTheme());

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
