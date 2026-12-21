import { useState } from 'react';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { formatDuration } from '../lib/format';
import type { UserProfileData } from '../lib/userProfile';
import { IconHeartFilled, IconPlus } from './Icons';

interface FavoritesCachedSectionProps {
  profile: UserProfileData;
  onPreview: (track: YouTubeResult) => void;
  onReserve: (track: YouTubeResult) => void;
  onToggleFavorite: (track: YouTubeResult) => void;
}

export function FavoritesCachedSection({
  profile,
  onPreview,
  onReserve,
  onToggleFavorite,
}: FavoritesCachedSectionProps) {
  const [view, setView] = useState<'favorites' | 'cached'>('favorites');
  const favorites = Object.values(profile.favorites);
  const cached = profile.recCache?.items ?? [];
  const list = view === 'favorites' ? favorites : cached;

  return (
    <div className="card" style={{ padding: '0.7rem 0.85rem' }}>
      <div className="feed-section-head">
        <div className="seg-switch" role="tablist" aria-label="Favorites or Cached">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'favorites'}
            className={view === 'favorites' ? 'active' : ''}
            onClick={() => setView('favorites')}
          >
            Favorites ({favorites.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'cached'}
            className={view === 'cached' ? 'active' : ''}
            onClick={() => setView('cached')}
          >
            Cached ({cached.length})
          </button>
        </div>
      </div>

      {list.length === 0 ? (
        <div className="hint-box">
          {view === 'favorites'
            ? 'Tap the heart on any song to save it to your Favorites.'
            : 'Recommended karaoke tracks cached on this device appear here.'}
        </div>
      ) : (
        <div className="result-list">
          {list.map((track) => (
            <div className="song-row" key={track.videoId}>
              <button type="button" className="song-hit" onClick={() => onPreview(track)}>
                <div className="song-thumb" style={{ width: 78, height: 44 }}>
                  <img src={track.thumbnailUrl} alt="" loading="lazy" />
                  {track.durationSec ? <span className="song-dur">{formatDuration(track.durationSec)}</span> : null}
                </div>
                <div className="track-meta">
                  <div className="track-title" style={{ WebkitLineClamp: 1 }}>{track.title}</div>
                  <div className="track-sub">{track.channel}</div>
                </div>
              </button>
              {view === 'favorites' && (
                <button
                  type="button"
                  className="fav-btn active"
                  aria-label={`Remove ${track.title} from favorites`}
                  onClick={() => onToggleFavorite(track)}
                >
                  <IconHeartFilled size={16} />
                </button>
              )}
              <button
                type="button"
                className="reserve-btn"
                style={{ width: 34, height: 34 }}
                aria-label={`Reserve ${track.title}`}
                onClick={() => onReserve(track)}
              >
                <IconPlus size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
