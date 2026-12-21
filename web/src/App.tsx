import { useEffect, useState } from 'react';
import { PlayerPage } from './pages/PlayerPage';
import { RemotePage } from './pages/RemotePage';
import { TvPage } from './pages/TvPage';

function normalizePath(pathname: string): '/remote' | '/tv' | '/player' {
  if (pathname.startsWith('/tv')) return '/tv';
  if (pathname.startsWith('/player')) return '/player';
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
    if (window.location.pathname !== target) {
      window.history.pushState({}, '', target);
    }
    setPath(target);
  };

  if (path === '/tv') return <TvPage onNavigate={navigate} />;
  if (path === '/player') return <PlayerPage onNavigate={navigate} />;
  return <RemotePage onNavigate={navigate} />;
}
