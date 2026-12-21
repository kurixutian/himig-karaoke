import { useEffect, useState } from 'react';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { formatDuration } from '../lib/format';
import {
  REC_CACHE_TTL_MS,
  computeUserInsights,
  getTopRecommendationSeed,
  isUserFavorite,
  saveRecommendationCache,
  type UserProfileData,
} from '../lib/userProfile';
import { searchYouTubeBrowser } from '../lib/webYoutube';
import { IconCheck, IconHeart, IconHeartFilled, IconPlus, IconRefresh } from './Icons';

interface YouTubeFeedProps {
  profile: UserProfileData;
  addedIds: Record<string, boolean>;
  onPreview: (track: YouTubeResult) => void;
  onReserve: (track: YouTubeResult, playNext: boolean) => void;
  onToggleFavorite: (track: YouTubeResult) => void;
  onQuickSearch: (term: string) => void;
  onProfileUpdated: (next: UserProfileData) => void;
}

const MOOD_CHIPS = ['For You', 'Favorites', 'OPM', 'Ballad', 'Party', '90s', 'Acoustic'];
const REFRESH_VARIANTS = ['karaoke', 'videoke', 'acoustic karaoke', 'minus one', 'karaoke hits'];

export function YouTubeFeed({
  profile,
  addedIds,
  onPreview,
  onReserve,
  onToggleFavorite,
  onQuickSearch,
  onProfileUpdated,
}: YouTubeFeedProps) {
  const [activeMood, setActiveMood] = useState('For You');
  const [refreshTick, setRefreshTick] = useState(0);
  const [items, setItems] = useState<YouTubeResult[]>(() => profile.recCache?.items ?? []);
  const [loading, setLoading] = useState(false);
  const insights = computeUserInsights(profile);

  useEffect(() => {
    if (activeMood === 'Favorites') return;
    const baseSeed = activeMood === 'For You' ? getTopRecommendationSeed(profile) : activeMood;
    const variant = REFRESH_VARIANTS[refreshTick % REFRESH_VARIANTS.length];
    const seed = refreshTick === 0 ? `${baseSeed} karaoke` : `${baseSeed} ${variant}`;
    const cached = profile.recCache;
    if (
      refreshTick === 0 &&
      activeMood === 'For You' &&
      cached &&
      cached.seedQuery === seed &&
      cached.items.length > 0 &&
      Date.now() - cached.fetchedAt < REC_CACHE_TTL_MS
    ) {
      setItems(cached.items);
      return;
    }

    let cancelled = false;
    setLoading(true);
    searchYouTubeBrowser(seed, true)
      .then((res) => {
        if (cancelled) return;
        setItems(res.results);
        if (res.results.length > 0) {
          onProfileUpdated(saveRecommendationCache(seed, res.results));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeMood, refreshTick]);

  const favoriteList = Object.values(profile.favorites);
  const displayedItems = activeMood === 'Favorites' ? favoriteList : items;

  return (
    <>
      <div className="chip-scroll-wrap">
        <div className="chip-scroll" role="tablist" aria-label="Discover karaoke">
          {MOOD_CHIPS.map((mood) => (
            <button
              key={mood}
              type="button"
              role="tab"
              aria-selected={activeMood === mood}
              className={`chip ${activeMood === mood ? 'active' : ''}`}
              onClick={() => setActiveMood(mood)}
            >
              {mood === 'Favorites' ? `Favorites (${favoriteList.length})` : mood}
            </button>
          ))}
        </div>
      </div>

      {activeMood !== 'Favorites' && insights.topSearches.length > 0 && (
        <div className="chip-scroll-wrap">
          <div className="chip-scroll" aria-label="Recent searches">
            {insights.topSearches.slice(0, 6).map((s) => (
              <button key={s.query} type="button" className="chip" onClick={() => onQuickSearch(s.query)}>
                {s.query}
              </button>
            ))}
          </div>
        </div>
      )}

      {activeMood === 'For You' && insights.onRepeat.length > 0 && (
        <>
          <div className="feed-section-head">
            <h3>On Repeat</h3>
            <span>Played 3+ times</span>
          </div>
          <div className="repeat-shelf">
            {insights.onRepeat.slice(0, 8).map((song) => {
              const asResult: YouTubeResult = {
                id: `yt_${song.videoId}`,
                videoId: song.videoId,
                source: 'youtube',
                title: song.title,
                channel: song.channel,
                durationSec: song.durationSec,
                thumbnailUrl: song.thumbnailUrl,
              };
              const isAdded = Boolean(addedIds[song.videoId]);
              return (
                <div className="repeat-card" key={song.videoId}>
                  <button type="button" className="repeat-card-hit" onClick={() => onPreview(asResult)}>
                    <div className="repeat-thumb">
                      <img src={song.thumbnailUrl} alt="" loading="lazy" decoding="async" />
                      <span className="repeat-badge">{song.validPlayCount}×</span>
                    </div>
                  </button>
                  <div className="repeat-meta">
                    <div className="track-meta">
                      <div className="track-title" style={{ fontSize: '0.8rem' }}>{song.title}</div>
                    </div>
                    <button
                      type="button"
                      className={`reserve-btn ${isAdded ? 'done' : ''}`}
                      aria-label={`Reserve ${song.title}`}
                      onClick={() => onReserve(asResult, false)}
                    >
                      {isAdded ? <IconCheck size={15} /> : <IconPlus size={15} />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <div className="feed-section-head">
        <h3>
          {activeMood === 'For You'
            ? 'Recommended for you'
            : activeMood === 'Favorites'
              ? 'Your Favorites'
              : `${activeMood} Karaoke`}
        </h3>
        {activeMood !== 'Favorites' && (
          <button
            type="button"
            className="icon-btn ghost"
            disabled={loading}
            aria-label="Refresh recommendations"
            title="Refresh recommendations"
            onClick={() => setRefreshTick((n) => n + 1)}
          >
            <IconRefresh size={16} className={loading ? 'spin' : undefined} />
          </button>
        )}
      </div>

      {displayedItems.length > 0 ? (
        <div className="card" style={{ padding: '0.25rem 0.7rem' }}>
          <div className="yt-compact-list">
            {displayedItems.map((r) => {
              const isAdded = Boolean(addedIds[r.videoId]);
              const fav = isUserFavorite(profile, r.videoId);
              return (
                <div className="song-row" key={r.id}>
                  <button type="button" className="song-hit" onClick={() => onPreview(r)} title="Tap to preview">
                    <div className="song-thumb">
                      <img src={r.thumbnailUrl} alt="" loading="lazy" decoding="async" />
                      {r.durationSec ? <span className="song-dur">{formatDuration(r.durationSec)}</span> : null}
                    </div>
                    <div className="track-meta">
                      <div className="track-title">{r.title}</div>
                      <div className="track-sub">{r.channel}</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    className={`fav-btn ${fav ? 'active' : ''}`}
                    aria-label={fav ? `Remove ${r.title} from favorites` : `Save ${r.title} to favorites`}
                    onClick={() => onToggleFavorite(r)}
                  >
                    {fav ? <IconHeartFilled size={16} /> : <IconHeart size={16} />}
                  </button>
                  <button
                    type="button"
                    className={`reserve-btn ${isAdded ? 'done' : ''}`}
                    aria-label={isAdded ? `Added ${r.title}` : `Reserve ${r.title}`}
                    onClick={() => onReserve(r, false)}
                  >
                    {isAdded ? <IconCheck size={17} /> : <IconPlus size={17} />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : activeMood === 'Favorites' ? (
        <div className="hint-box">Tap the heart icon on any song to save it to Favorites.</div>
      ) : (
        !loading && <div className="hint-box">Search a song above to build your personal karaoke feed.</div>
      )}
    </>
  );
}
