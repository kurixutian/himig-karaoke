import { describe, expect, it } from 'vitest';
import { preserveBrowserModeParam } from '../../App';

describe('preserveBrowserModeParam', () => {
  it('preserves ?mode=browser on /tv', () => {
    expect(preserveBrowserModeParam('/tv', '?mode=browser')).toBe('/tv?mode=browser');
  });

  it('preserves &mode=browser on /remote?code=ABC12', () => {
    expect(preserveBrowserModeParam('/remote?code=ABC12', '?mode=browser')).toBe(
      '/remote?code=ABC12&mode=browser',
    );
  });

  it('does not duplicate if mode=browser is already present', () => {
    expect(preserveBrowserModeParam('/tv?mode=browser', '?mode=browser')).toBe('/tv?mode=browser');
    expect(preserveBrowserModeParam('/remote?code=ABC12&mode=browser', '?mode=browser')).toBe(
      '/remote?code=ABC12&mode=browser',
    );
  });

  it('leaves path untouched when mode=browser is absent', () => {
    expect(preserveBrowserModeParam('/tv', '')).toBe('/tv');
    expect(preserveBrowserModeParam('/remote?code=ABC12', '?code=ABC12')).toBe('/remote?code=ABC12');
    expect(preserveBrowserModeParam('/tv', '?mode=lan')).toBe('/tv');
  });
});
