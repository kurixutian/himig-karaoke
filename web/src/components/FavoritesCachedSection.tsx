import { useEffect, useState } from 'react';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { formatDuration } from '../lib/format';
import {
  clearOfflineBlobs,
  deleteOfflineBlob,
  getOfflineCacheSummary,
  type OfflineCacheSummary,
} from '../lib/offlineMediaCache';
import {
  clearAllLocalCacheKeys,
  getCachedTracks,
  setUserLocalCacheKey,
  type UserProfileData,
  type UserSongStat,
} from '../lib/userProfile';
import { IconHeartFilled, IconPin, IconPinFilled, IconPlus, IconSearch, IconTrash } from './Icons';
import { ConfirmDialog } from './shared/ConfirmDialog';

import { getSongBadges } from '../lib/karaokeRanking';

interface FavoritesCachedSectionProps {
  profile: UserProfileData;
  activeTracks?: Array<{ videoId?: string; title: string }>;
  playedTracks?: Array<{ videoId?: string; title: string }>;
  onPreview: (track: YouTubeResult) => void;
  onReserve: (track: YouTubeResult) => void;
  onReserveCached?: (stat: UserSongStat) => void;
  onToggleFavorite: (track: YouTubeResult) => void;
  onTogglePin?: (stat: { videoId: string; title: string; channel: string; thumbnailUrl?: string; durationSec?: number | null; source?: 'youtube' | 'local' }) => void;
  onProfileUpdated?: (next: UserProfileData) => void;
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
}

export function FavoritesCachedSection({
  profile,
  activeTracks = [],
  playedTracks = [],
  onPreview,
  onReserve,
  onReserveCached,
  onToggleFavorite,
  onTogglePin,
  onProfileUpdated,
}: FavoritesCachedSectionProps) {
  const [view, setView] = useState<'favorites' | 'cached'>('favorites');
  const [filter, setFilter] = useState('');
  const [summary, setSummary] = useState<OfflineCacheSummary | null>(null);
  const [confirmClearOffline, setConfirmClearOffline] = useState(false);

  const favorites = Object.values(profile.favorites);
  const cached = getCachedTracks(profile);

  useEffect(() => {
    if (view !== 'cached') return;
    void getOfflineCacheSummary().then(setSummary);
  }, [view, cached.length]);

  const rawCount = view === 'favorites' ? favorites.length : cached.length;
  const q = filter.trim().toLowerCase();
  const filteredFavs = q ? favorites.filter((t) => `${t.title} ${t.channel}`.toLowerCase().includes(q)) : favorites;
  const filteredCached = q ? cached.filter((t) => `${t.title} ${t.channel}`.toLowerCase().includes(q)) : cached;

  const handleDeleteOffline = async (stat: UserSongStat) => {
    if (!stat.localCacheKey) return;
    await deleteOfflineBlob(stat.localCacheKey);
    const next = setUserLocalCacheKey(stat.videoId, undefined);
    onProfileUpdated?.(next);
    setSummary(await getOfflineCacheSummary());
  };

  const handleClearOffline = async () => {
    await clearOfflineBlobs();
    onProfileUpdated?.(clearAllLocalCacheKeys());
    setConfirmClearOffline(false);
    setSummary(await getOfflineCacheSummary());
  };

  return (
    <div className="card" style={{ padding: '0.7rem 0.85rem' }}>
      <div className="feed-section-head">
        <div className="seg-switch" role="tablist" aria-label="Favorites or Cached">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'favorites'}
            className={view === 'favorites' ? 'active' : ''}
            onClick={() => { setView('favorites'); setFilter(''); }}
          >
            Favorites ({favorites.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'cached'}
            className={view === 'cached' ? 'active' : ''}
            onClick={() => { setView('cached'); setFilter(''); }}
          >
            Cached ({cached.length})
          </button>
        </div>
      </div>

      {rawCount > 5 && (
        <div className="search-bar-wrap" style={{ padding: '0.18rem 0.7rem' }}>
          <IconSearch size={15} />
          <input
            type="search"
            placeholder={view === 'favorites' ? 'Filter favorites...' : 'Filter cached...'}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            style={{ fontSize: '0.84rem', padding: '0.38rem 0.25rem' }}
          />
        </div>
      )}

      {view === 'cached' && summary && summary.count > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
          <div className="admin-row" style={{ padding: '0.15rem 0', borderBottom: 'none' }}>
            <span className="track-sub tabular">
              Offline storage: {formatMb(summary.totalBytes)} / {formatMb(summary.maxBytes)} ({summary.count} file{summary.count === 1 ? '' : 's'})
            </span>
            <button type="button" className="ghost" style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }} onClick={() => setConfirmClearOffline(true)}>
              Clear offline files
            </button>
          </div>
          <div className="cache-bar">
            <div className="cache-bar-fill" style={{ width: `${Math.min(100, (summary.totalBytes / summary.maxBytes) * 100)}%` }} />
          </div>
        </div>
      )}

      {view === 'favorites' ? (
        filteredFavs.length === 0 ? (
          <div className="hint-box">Tap the heart on any song to save it to your Favorites.</div>
        ) : (
          <div className="result-list">
            {filteredFavs.map((track) => {
              const badges = getSongBadges(track, activeTracks, playedTracks);
              return (
              <div className="song-row" key={track.videoId}>
                <button type="button" className="song-hit" onClick={() => onPreview(track)}>
                  <div className="song-thumb" style={{ width: 78, height: 44 }}>
                    <img src={track.thumbnailUrl} alt="" loading="lazy" decoding="async" />
                    {track.durationSec ? <span className="song-dur">{formatDuration(track.durationSec)}</span> : null}
                  </div>
                  <div className="track-meta">
                    <div className="track-title" style={{ WebkitLineClamp: 1 }}>{track.title}</div>
                    <div className="track-sub">{track.channel}</div>
                    {badges.map((badge) => <span className="pill-badge" key={badge}>{badge}</span>)}
                  </div>
                </button>
                <button type="button" className="fav-btn active" aria-label={`Remove ${track.title} from favorites`} onClick={() => onToggleFavorite(track)}>
                  <IconHeartFilled size={16} />
                </button>
                <button type="button" className="reserve-btn" aria-label={`Reserve ${track.title}`} onClick={() => onReserve(track)}>
                  <IconPlus size={16} />
                </button>
              </div>
              );
            })}
          </div>
        )
      ) : filteredCached.length === 0 ? (
        <div className="hint-box">
          Songs played 3 times (or pinned) appear here automatically. Local files save for offline replay.
        </div>
      ) : (
        <div className="result-list">
          {filteredCached.map((stat) => {
            const asYt: YouTubeResult = { id: `yt_${stat.videoId}`, videoId: stat.videoId, source: 'youtube', title: stat.title, channel: stat.channel, durationSec: stat.durationSec, thumbnailUrl: stat.thumbnailUrl };
            const badges = getSongBadges({ videoId: stat.videoId, title: stat.title }, activeTracks, playedTracks);
            return (
              <div className="song-row" key={stat.videoId}>
                <button
                  type="button"
                  className="song-hit"
                  onClick={() => (stat.source === 'youtube' ? onPreview(asYt) : onReserveCached?.(stat))}
                >
                  <div className="song-thumb" style={{ width: 78, height: 44 }}>
                    {stat.thumbnailUrl ? <img src={stat.thumbnailUrl} alt="" loading="lazy" decoding="async" /> : null}
                    <span className="song-dur">{stat.validPlayCount}×</span>
                  </div>
                  <div className="track-meta">
                    <div className="track-title" style={{ WebkitLineClamp: 1 }}>{stat.title}</div>
                    <div className="track-sub" style={{ display: 'flex', gap: '0.3rem', alignItems: 'center', flexWrap: 'wrap' }}>
                      <span className={`pill-badge ${stat.source === 'local' && stat.localCacheKey ? 'ok' : ''}`}>
                        {stat.source === 'local' && stat.localCacheKey ? 'Offline' : 'Quick Launch'}
                      </span>
                      {stat.pinnedCache && <span className="pill-badge">Pinned</span>}
                      {badges.map((badge) => <span className="pill-badge" key={badge}>{badge}</span>)}
                    </div>
                  </div>
                </button>
                {onTogglePin && (
                  <button type="button" className={`fav-btn ${stat.pinnedCache ? 'active' : ''}`} aria-label={stat.pinnedCache ? `Unpin ${stat.title}` : `Pin ${stat.title}`} onClick={() => onTogglePin(stat)}>
                    {stat.pinnedCache ? <IconPinFilled size={16} /> : <IconPin size={16} />}
                  </button>
                )}
                {stat.source === 'local' && stat.localCacheKey && (
                  <button type="button" className="icon-btn danger" aria-label={`Delete offline file for ${stat.title}`} onClick={() => void handleDeleteOffline(stat)}>
                    <IconTrash size={15} />
                  </button>
                )}
                <button type="button" className="reserve-btn" aria-label={`Reserve ${stat.title}`} onClick={() => (onReserveCached ? onReserveCached(stat) : onReserve(asYt))}>
                  <IconPlus size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirmClearOffline}
        title="Clear offline files?"
        message="This removes all cached local karaoke video/audio blobs saved in IndexedDB on this device."
        confirmLabel="Clear files"
        onCancel={() => setConfirmClearOffline(false)}
        onConfirm={() => void handleClearOffline()}
      />
    </div>
  );
}
