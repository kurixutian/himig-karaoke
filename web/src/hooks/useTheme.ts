import { useCallback, useState } from 'react';

export type MaterialTheme = 'obsidian' | 'sage' | 'sky' | 'lavender' | 'sand';

export const MATERIAL_THEMES: ReadonlyArray<{ id: MaterialTheme; label: string; dot: string }> = [
  { id: 'obsidian', label: 'Obsidian', dot: '#6ee7b7' },
  { id: 'sage', label: 'Sage', dot: '#9cd6b5' },
  { id: 'sky', label: 'Sky', dot: '#94ccf5' },
  { id: 'lavender', label: 'Lavender', dot: '#cbc0ff' },
  { id: 'sand', label: 'Sand', dot: '#f2be9b' },
];

export const THEME_KEY = 'himig_ktv_theme_v1';
export const AMOLED_KEY = 'himig_ktv_amoled_v1';

interface MiniStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

function defaultStorage(): MiniStorage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadTheme(storage: MiniStorage | null = defaultStorage()): MaterialTheme {
  try {
    const val = storage?.getItem(THEME_KEY);
    if (val === 'obsidian' || val === 'sage' || val === 'sky' || val === 'lavender' || val === 'sand') return val;
  } catch {
    // ignore storage errors
  }
  return 'obsidian';
}

export function applyTheme(theme: MaterialTheme, storage: MiniStorage | null = defaultStorage()): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
  try {
    storage?.setItem(THEME_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

export function loadAmoled(storage: MiniStorage | null = defaultStorage()): boolean {
  try {
    return storage?.getItem(AMOLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function applyAmoled(enabled: boolean, storage: MiniStorage | null = defaultStorage()): void {
  if (typeof document !== 'undefined') {
    if (enabled) document.documentElement.setAttribute('data-amoled', 'true');
    else document.documentElement.removeAttribute('data-amoled');
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    metaTheme?.setAttribute('content', enabled ? '#000000' : '#09090b');
  }
  try {
    storage?.setItem(AMOLED_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function useTheme(): [MaterialTheme, (next: MaterialTheme) => void] {
  const [theme, setThemeState] = useState<MaterialTheme>(() => loadTheme());
  const setTheme = useCallback((next: MaterialTheme) => {
    setThemeState(next);
    applyTheme(next);
  }, []);
  return [theme, setTheme];
}

export function useAmoled(): [boolean, (enabled: boolean) => void] {
  const [amoled, setAmoledState] = useState<boolean>(() => loadAmoled());
  const setAmoled = useCallback((enabled: boolean) => {
    setAmoledState(enabled);
    applyAmoled(enabled);
  }, []);
  return [amoled, setAmoled];
}
