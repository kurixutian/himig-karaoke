import { describe, expect, it, vi } from 'vitest';
import { hostTvPresentation, openHostControls } from '../hostTvPresentation';

describe('host TV presentation routing', () => {
  it('opens visible Host Controls from an idle TV lobby', () => {
    const navigate = vi.fn();
    openHostControls(navigate);
    expect(navigate).toHaveBeenCalledWith('/remote');
    expect(hostTvPresentation('host', '/remote', null)).toEqual({
      showStage: false,
      showControls: true,
      showFloatingPlayer: false,
    });
  });

  it('keeps the floating player hidden until a current song exists', () => {
    expect(hostTvPresentation('host', '/remote', null).showFloatingPlayer).toBe(false);
    expect(hostTvPresentation('host', '/remote', { id: 'track', title: 'Song' } as never).showFloatingPlayer).toBe(true);
  });
});
