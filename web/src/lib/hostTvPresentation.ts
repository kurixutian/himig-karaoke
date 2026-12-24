import type { StandaloneRole } from '../hooks/useStandaloneRoom';
import type { StandaloneTrack } from './webKaraoke';

export function hostTvPresentation(role: StandaloneRole, route: string, current: StandaloneTrack | null) {
  const showStage = role === 'host' && route === '/tv';
  return {
    showStage,
    showControls: role === 'host' && route !== '/tv',
    showFloatingPlayer: role === 'host' && route !== '/tv' && current !== null,
  };
}

export function openHostControls(navigate: (path: string) => void): void {
  navigate('/remote');
}
