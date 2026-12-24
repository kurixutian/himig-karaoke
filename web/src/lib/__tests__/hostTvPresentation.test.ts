import { describe, expect, it, vi } from 'vitest';
import { hostTvPresentation, openHostControls } from '../hostTvPresentation';

describe('host TV presentation routing', () => {
  it('opens visible Host Controls from an idle TV lobby', () => {
    const navigate = vi.fn();
    openHostControls(navigate);
    expect(navigate).toHaveBeenCalledWith('/remote');
    expect(hostTvPresentation('host', '/remote')).toEqual({
      showStage: false,
      showControls: true,
    });
  });

  it('does not expose a floating player in host presentation', () => {
    expect(hostTvPresentation('host', '/remote')).not.toHaveProperty('showFloatingPlayer');
  });
});
