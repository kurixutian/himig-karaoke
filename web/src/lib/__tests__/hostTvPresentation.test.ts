import { describe, expect, it, vi } from 'vitest';
import { hostTvPresentation, openHostControls, shouldShowSoloHostStage } from '../hostTvPresentation';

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

  it('shows inline host stage only when host is solo with a current song', () => {
    expect(shouldShowSoloHostStage('host', 0, true)).toBe(true);
    expect(shouldShowSoloHostStage('host', 1, true)).toBe(false);
    expect(shouldShowSoloHostStage('host', 0, false)).toBe(false);
    expect(shouldShowSoloHostStage('remote', 0, true)).toBe(false);
    expect(shouldShowSoloHostStage('none', 0, true)).toBe(false);
  });
});
