import { useEffect, useState } from 'react';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { formatDuration } from '../lib/format';
import {
  REC_CACHE_TTL_MS,
  computeUserInsights,
  getTopRecommendationSeed,
  saveRecommendationCache,
  type UserProfileData,
} from '../lib/userProfile';
import { searchYouTubeBrowser } from '../lib/webYoutube';
import { IconCheck, IconPlus } from './Icons';

interface YouTubeFeedProps {
  profile: UserProfileData;
  addedIds: Record<string, boolean>;
  onPreview: (track: YouTubeResult) => void;
  onReserve: (track: YouTubeResult, playNext: boolean) => void;
  onQuickSearch: (term: string) => void;
  onProfileUpdated: (next: UserProfileData) => void;
}

const MOOD_CHIPS = ['For You', 'OPM', 'Ballad', 'Party', '90s', 'Acoustic'];

export function YouTubeFeed({
  profile,
  addedIds,
  onPreview,
  onReserve,
  onQuickSearch,
  onProfileUpdated,
}: YouTubeFeedProps) {
  const [activeMood, setActiveMood] = useState('For You');
  const [items, setItems] = useState<YouTubeResult[]>(() => profile.recCache?.items ?? []);
  const [loading, setLoading] = useState(false);
  const insights = computeUserInsights(profile);

  useEffect(() => {
    const seed = activeMood === 'For You' ? getTopRecommendationSeed(profile) : `${activeMood} karaoke`;
    const cached = profile.recCache;
    if (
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
        if (activeMood === 'For You' && res.results.length > 0) {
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
  }, [activeMood]);

  return (
    <>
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
            {mood}
          </button>
        ))}
      </div>

      {insights.topSearches.length > 0 && (
        <div className="chip-scroll" aria-label="Recent searches">
          {insights.topSearches.slice(0, 6).map((s) => (
            <button
              key={s.query}
              type="button"
              className="chip"
              onClick={() => onQuickSearch(s.query)}
            >
              {s.query}
            </button>
          ))}
        </div>
      )}

      {insights.onRepeat.length > 0 && (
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
                      <img src={song.thumbnailUrl} alt="" loading="lazy" />
                      <span className="repeat-badge">{song.playCount}×</span>
                    </div>
                  </button>
                  <div className="repeat-meta">
                    <div className="track-meta">
                      <div className="track-title" style={{ fontSize: '0.8rem' }}>{song.title}</div>
                    </div>
                    <button
                      type="button"
                      className={`reserve-btn ${isAdded ? 'done' : ''}`}
                      style={{ width: 30, height: 30, flexShrink: 0 }}
                      aria-label={`Reserve ${song.title}`}
                      onClick={() => onReserve(asResult, false)}
                    >
                      {isAdded ? <IconCheck size={14} /> : <IconPlus size={14} />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      <div className="feed-section-head">
        <h3>{activeMood === 'For You' ? 'Recommended for you' : `${activeMood} Karaoke`}</h3>
        <span>{loading ? 'Loading...' : `${items.length} tracks`}</span>
      </div>

      {items.length > 0 ? (
        <div className="yt-feed-grid">
          {items.map((r) => {
            const isAdded = Boolean(addedIds[r.videoId]);
            return (
              <div className="yt-card" key={r.id}>
                <button
                  type="button"
                  className="yt-card-thumb"
                  onClick={() => onPreview(r)}
                  title="Tap to preview"
                >
                  <img src={r.thumbnailUrl} alt="" loading="lazy" />
                  {r.durationSec ? <span className="song-dur">{formatDuration(r.durationSec)}</span> : null}
                </button>
                <div className="yt-card-body">
                  <div className="track-meta">
                    <div className="track-title">{r.title}</div>
                    <div className="track-sub">{r.channel}</div>
                  </div>
                  <button
                    type="button"
                    className={`reserve-btn ${isAdded ? 'done' : ''}`}
                    aria-label={isAdded ? `Added ${r.title}` : `Reserve ${r.title}`}
                    onClick={() => onReserve(r, false)}
                  >
                    {isAdded ? <IconCheck size={17} /> : <IconPlus size={17} />}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        !loading && <div className="hint-box">Search a song above to build your personal karaoke feed.</div>
      )}
    </>
  );
}
