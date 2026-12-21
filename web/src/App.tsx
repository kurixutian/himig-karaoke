import { useEffect, useState } from 'react';
import { PlayerPage } from './pages/PlayerPage';
import { RemotePage } from './pages/RemotePage';
import { TvPage } from './pages/TvPage';

const BASE_PREFIX = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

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

  if (path === '/tv') return <TvPage onNavigate={navigate} />;
  if (path === '/player') return <PlayerPage onNavigate={navigate} />;
  return <RemotePage onNavigate={navigate} />;
}
