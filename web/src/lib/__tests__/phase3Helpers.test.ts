import { describe, expect, it } from 'vitest';
import { applyAmoled, applyTheme, loadAmoled, loadTheme } from '../../hooks/useTheme';
import { applyVocalKeyModifier } from '../webYoutube';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe('Phase 3 helpers', () => {
  it('persists Material You theme and Pure AMOLED toggle', () => {
    const store = createMemoryStorage();
    expect(loadTheme(store)).toBe('obsidian');
    expect(loadAmoled(store)).toBe(false);

    applyTheme('sage', store);
    expect(loadTheme(store)).toBe('sage');

    applyTheme('sky', store);
    applyAmoled(true, store);
    expect(loadTheme(store)).toBe('sky');
    expect(loadAmoled(store)).toBe(true);

    applyAmoled(false, store);
    expect(loadAmoled(store)).toBe(false);
  });

  it('appends vocal-key search modifiers without duplicating existing terms', () => {
    expect(applyVocalKeyModifier('Dahil Ikaw', null)).toBe('Dahil Ikaw');
    expect(applyVocalKeyModifier('Dahil Ikaw', 'male')).toBe('Dahil Ikaw male key');
    expect(applyVocalKeyModifier('Dahil Ikaw', 'female')).toBe('Dahil Ikaw female key');
    expect(applyVocalKeyModifier('Dahil Ikaw', 'lower')).toBe('Dahil Ikaw lower key');
    expect(applyVocalKeyModifier('Dahil Ikaw', 'duet')).toBe('Dahil Ikaw duet');
    expect(applyVocalKeyModifier('Dahil Ikaw Female Key', 'female')).toBe('Dahil Ikaw Female Key');
    expect(applyVocalKeyModifier('   ', 'duet')).toBe('');
  });
});
