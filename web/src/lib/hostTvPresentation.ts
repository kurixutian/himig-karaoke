import type { StandaloneRole } from '../hooks/useStandaloneRoom';

export function hostTvPresentation(role: StandaloneRole, route: string) {
  const showStage = role === 'host' && route === '/tv';
  return {
    showStage,
    showControls: role === 'host' && route !== '/tv',
  };
}

export function shouldShowSoloHostStage(
  role: StandaloneRole,
  connectedPeers: number,
  hasCurrent: boolean,
): boolean {
  return role === 'host' && connectedPeers === 0 && hasCurrent;
}

export function openHostControls(navigate: (path: string) => void): void {
  navigate('/remote');
}
