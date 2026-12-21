import { beforeEach, describe, expect, it, vi } from 'vitest';
import { extractRoomCodeFromQr } from '../../components/QrScannerSheet';
import {
  clearAllLocalCacheKeys,
  loadUserProfile,
  recordUserValidPlay,
  setUserLocalCacheKey,
  toggleUserFavorite,
} from '../userProfile';

function installMemoryLocalStorage() {
  const map = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => { map.set(k, v); },
    removeItem: (k: string) => { map.delete(k); },
    clear: () => { map.clear(); },
  });
}

describe('Phase 5 helpers', () => {
  beforeEach(() => {
    installMemoryLocalStorage();
  });

  it('clearAllLocalCacheKeys clears offline keys without wiping valid plays or favorites', () => {
    toggleUserFavorite({
      id: 'yt_abc12345678',
      videoId: 'abc12345678',
      source: 'youtube',
      title: 'Fav Track',
      channel: 'Karaoke',
      durationSec: 200,
      thumbnailUrl: '',
    });
    recordUserValidPlay({
      videoId: 'loc_demo_1024',
      title: 'Local Demo',
      channel: 'Local File',
      source: 'local',
    });
    setUserLocalCacheKey('loc_demo_1024', 'loc_demo_1024');
    expect(loadUserProfile().songs.loc_demo_1024.localCacheKey).toBe('loc_demo_1024');

    const cleared = clearAllLocalCacheKeys();
    expect(cleared.songs.loc_demo_1024.localCacheKey).toBeUndefined();
    expect(cleared.songs.loc_demo_1024.validPlayCount).toBe(1);
    expect(cleared.songs.loc_demo_1024.cachedAt).toBeNull();
    expect(cleared.favorites.abc12345678?.title).toBe('Fav Track');
  });

  it('extractRoomCodeFromQr handles both P2P and Node/APK LAN QR URLs', () => {
    expect(extractRoomCodeFromQr('https://kurixutian.github.io/himig-karaoke/remote?code=K7M2P')).toBe('K7M2P');
    expect(extractRoomCodeFromQr('http://192.168.1.44:8555/remote?code=ab23c&t=secretToken123')).toBe('AB23C');
    expect(extractRoomCodeFromQr('ZX98W')).toBe('ZX98W');
  });
});
