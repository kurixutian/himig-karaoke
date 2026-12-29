import { Suspense, lazy, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/shared/ErrorBoundary';

const StandaloneKaraoke = lazy(() =>
  import('./components/StandaloneKaraoke').then((m) => ({ default: m.StandaloneKaraoke })),
);
const PlayerPage = lazy(() => import('./pages/PlayerPage').then((m) => ({ default: m.PlayerPage })));
const RemotePage = lazy(() => import('./pages/RemotePage').then((m) => ({ default: m.RemotePage })));
const TvPage = lazy(() => import('./pages/TvPage').then((m) => ({ default: m.TvPage })));

const BASE_PREFIX = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

function shouldUseStandaloneBrowserMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (window.location.hostname.endsWith('.github.io')) return true;
  return new URLSearchParams(window.location.search).get('mode') === 'browser';
}

export function preserveBrowserModeParam(targetPath: string, currentSearch: string): string {
  if (new URLSearchParams(currentSearch).get('mode') !== 'browser') return targetPath;
  if (/[?&]mode=browser(?:&|$)/.test(targetPath)) return targetPath;
  const separator = targetPath.includes('?') ? '&' : '?';
  return `${targetPath}${separator}mode=browser`;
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
  const [standaloneMode] = useState(() => shouldUseStandaloneBrowserMode());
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
    const full = preserveBrowserModeParam(`${BASE_PREFIX}${target}`, window.location.search);
    if (window.location.pathname + window.location.search !== full) {
      window.history.pushState({}, '', full);
    }
    setPath(target);
  };

  if (standaloneMode) {
    return (
      <ErrorBoundary>
        <Suspense fallback={null}>
          <StandaloneKaraoke route={path} basePrefix={BASE_PREFIX} onNavigate={navigate} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <Suspense fallback={null}>
        {path === '/tv' ? (
          <TvPage onNavigate={navigate} />
        ) : path === '/player' ? (
          <PlayerPage onNavigate={navigate} />
        ) : (
          <RemotePage onNavigate={navigate} />
        )}
      </Suspense>
    </ErrorBoundary>
  );
}
