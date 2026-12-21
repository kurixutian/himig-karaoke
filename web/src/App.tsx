import { useEffect, useState } from 'react';
import { StandaloneKaraoke } from './components/StandaloneKaraoke';
import { PlayerPage } from './pages/PlayerPage';
import { RemotePage } from './pages/RemotePage';
import { TvPage } from './pages/TvPage';

const BASE_PREFIX = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

function shouldUseStandaloneBrowserMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.hostname.endsWith('.github.io')) return true;
  return new URLSearchParams(window.location.search).get('mode') === 'browser';
}

function stripBase(pathname: string): string {
  if (BASE_PREFIX && pathname.startsWith(BASE_PREFIX)) {
    return pathname.slice(BASE_PREFIX.length) || '/';
  }
  return pathname;
}

function normalizePath(pathname: string): '/remote' | '/tv' | '/player' {
  const clean = stripBase(pathname);
  if (clean.startsWith('/tv')) return '/tv';
  if (clean.startsWith('/player')) return '/player';
  return '/remote';
}

export function App() {
  const [path, setPath] = useState<'/remote' | '/tv' | '/player'>(() =>
    normalizePath(window.location.pathname),
  );

  useEffect(() => {
    const onPop = () => setPath(normalizePath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = (next: string) => {
    const target = normalizePath(next);
    const full = `${BASE_PREFIX}${target}`;
    if (window.location.pathname !== full) {
      window.history.pushState({}, '', full);
    }
    setPath(target);
  };

  if (shouldUseStandaloneBrowserMode()) {
    return (
      <StandaloneKaraoke
        route={path}
        basePrefix={BASE_PREFIX}
        onNavigate={navigate}
      />
    );
  }

  if (path === '/tv') return <TvPage onNavigate={navigate} />;
  if (path === '/player') return <PlayerPage onNavigate={navigate} />;
  return <RemotePage onNavigate={navigate} />;
}
