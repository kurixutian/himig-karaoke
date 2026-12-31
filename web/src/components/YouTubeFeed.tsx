import { useEffect, useRef, useState } from 'react';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { formatDuration } from '../lib/format';
import {
  REC_CACHE_TTL_MS,
  computeUserInsights,
  extractArtistFromKaraokeTitle,
  getRecommendationSeeds,
  isUserFavorite,
  normalizeKaraokeBaseTitle,
  saveRecommendationCache,
  type UserProfileData,
} from '../lib/userProfile';
import { filterBlockedVideos, isEmbedRiskChannel, resetPipedCooldowns, searchYouTubeBrowser } from '../lib/webYoutube';
import { IconCheck, IconHeart, IconHeartFilled, IconPlus, IconRefresh } from './Icons';
import { appendDeduplicated, diversifyKaraokeRecommendations, getLocalArtistAffinity, getSongBadges, rankKaraokeResults } from '../lib/karaokeRanking';
import type { StandaloneTrack } from '../lib/webKaraoke';

interface YouTubeFeedProps {
  profile: UserProfileData;
  activeTracks?: StandaloneTrack[];
  playedTracks?: Array<{ videoId?: string; title: string }>;
  addedIds: Record<string, boolean>;
  roomNowPlayingTitle?: string | null;
  onPreview: (track: YouTubeResult) => void;
  onReserve: (track: YouTubeResult, playNext: boolean) => void;
  onToggleFavorite: (track: YouTubeResult) => void;
  onProfileUpdated: (next: UserProfileData) => void;
}

const MOOD_CHIPS = ['For You', 'Favorites', 'OPM', 'Ballad', 'Party', '90s', 'Acoustic'];
const REFRESH_VARIANTS = ['karaoke', 'videoke', 'acoustic karaoke', 'minus one', 'karaoke hits'];

export function YouTubeFeed({
  profile,
  activeTracks = [],
  playedTracks = [],
  addedIds,
  roomNowPlayingTitle,
  onPreview,
  onReserve,
  onToggleFavorite,
  onProfileUpdated,
}: YouTubeFeedProps) {
  const [activeMood, setActiveMood] = useState('For You');
  const [refreshTick, setRefreshTick] = useState(0);
  const [items, setItems] = useState<YouTubeResult[]>(() =>
    filterBlockedVideos(profile.recCache?.items ?? []).filter((i) => !isEmbedRiskChannel(i.channel)),
  );
  const [loading, setLoading] = useState(false);
  const [moreLoading, setMoreLoading] = useState(false);
  const [morePage, setMorePage] = useState(0);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [noMore, setNoMore] = useState(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const lastSeedsRef = useRef<string[]>([]);
  const lastMoodRef = useRef(activeMood);
  const insights = computeUserInsights(profile);

  useEffect(() => {
    if (lastMoodRef.current !== activeMood) {
      lastMoodRef.current = activeMood;
      seenIdsRef.current.clear();
      lastSeedsRef.current = [];
    }
    if (activeMood === 'Favorites') return;
    setNextPageToken(null);
    setMorePage(0);
    setNoMore(false);
    const isForYou = activeMood === 'For You';
    const cached = profile.recCache;
    if (
      refreshTick === 0 &&
      isForYou &&
      cached &&
      cached.seedQuery.startsWith('mix:') &&
      cached.items.length > 0 &&
      Date.now() - cached.fetchedAt < REC_CACHE_TTL_MS
    ) {
      const cleanCached = filterBlockedVideos(cached.items).filter((i) => !isEmbedRiskChannel(i.channel));
      if (cleanCached.length > 0) {
        lastSeedsRef.current = cached.seedQuery.replace(/^mix:/, '').split('|').filter(Boolean);
        cleanCached.forEach((item) => seenIdsRef.current.add(item.videoId));
        setItems(cleanCached);
        return;
      }
    }

    const roomQueueTitles = activeTracks.map((t) => t.title);
    const seeds = isForYou
      ? getRecommendationSeeds(profile, 3, roomNowPlayingTitle, {
          excludeSeeds: refreshTick > 0 ? lastSeedsRef.current : [],
          roomQueueTitles,
        })
      : [`${activeMood} ${REFRESH_VARIANTS[(refreshTick + Math.floor(Math.random() * 2)) % REFRESH_VARIANTS.length]}`];
    lastSeedsRef.current = seeds;

    let cancelled = false;
    setLoading(true);
    Promise.all(seeds.map((s) => searchYouTubeBrowser(s, true)))
      .then((responses) => {
        if (cancelled) return;
        const seen = new Set<string>();
        const merged: YouTubeResult[] = [];
        // Interleave results across seeds so no single query dominates the feed.
        const perSeedCap = isForYou ? 8 : 20;
        const lists = responses.map((r) => r.results.slice(0, perSeedCap));
        setNextPageToken(responses[0]?.nextPageToken ?? null);
        const maxLen = Math.max(0, ...lists.map((l) => l.length));
        for (let i = 0; i < maxLen; i++) {
          for (const list of lists) {
            const track = list[i];
            if (!track || seen.has(track.videoId)) continue;
            seen.add(track.videoId);
            merged.push(track);
          }
        }
        const artists = Object.values(profile.favorites).flatMap((f) => {
          const extracted = extractArtistFromKaraokeTitle(f.title, f.channel);
          return extracted ? [f.channel, extracted] : [f.channel];
        });
        const frequent = insights.topSongs.map((song) => song.title);
        const ranked = rankKaraokeResults(merged, isForYou ? '' : activeMood, artists, frequent, getLocalArtistAffinity(profile));

        const excludeVideoIds = new Set<string>(activeTracks.map((t) => t.videoId).filter((id): id is string => Boolean(id)));
        const excludeTitleKeys = new Set<string>(activeTracks.map((t) => normalizeKaraokeBaseTitle(t.title)).filter(Boolean));
        if (refreshTick > 0) {
          if (seenIdsRef.current.size > 90) seenIdsRef.current.clear();
          seenIdsRef.current.forEach((id) => excludeVideoIds.add(id));
        }
        const finalItems = diversifyKaraokeRecommendations(ranked, {
          excludeVideoIds,
          excludeTitleKeys,
          limit: 14,
          jitter: refreshTick > 0 ? 7 : isForYou ? 2.5 : 0,
        });
        finalItems.forEach((item) => seenIdsRef.current.add(item.videoId));
        setItems(finalItems);
        setMorePage(0); setNoMore(finalItems.length === 0);
        if (isForYou && finalItems.length > 0) {
          onProfileUpdated(saveRecommendationCache(`mix:${seeds.join('|')}`, finalItems));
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

  const loadMore = async () => {
    if (activeMood === 'Favorites' || moreLoading || noMore) return;
    setMoreLoading(true);
    const variant = REFRESH_VARIANTS[morePage % REFRESH_VARIANTS.length];
    const fallbackQuery =
      activeMood === 'For You'
        ? (getRecommendationSeeds(profile, 1, roomNowPlayingTitle)[0] ?? 'OPM karaoke hits')
        : `${activeMood} ${variant} ${morePage + 2}`;
    try {
      const next = await searchYouTubeBrowser(nextPageToken ? (activeMood === 'For You' ? (profile.recCache?.seedQuery.split('|')[0]?.replace(/^mix:/, '') || fallbackQuery) : activeMood) : fallbackQuery, true, nextPageToken);
      const ranked = rankKaraokeResults(next.results, activeMood, Object.values(profile.favorites).map((f) => f.channel), insights.topSongs.map((song) => song.title), getLocalArtistAffinity(profile));
      const combined = appendDeduplicated(items, ranked, (item) => item.videoId);
      setNoMore(combined.length === items.length);
      setNextPageToken(next.nextPageToken);
      setItems(combined); setMorePage((n) => n + 1);
    } catch { setNoMore(true); }
    finally { setMoreLoading(false); }
  };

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
                  <div className="repeat-thumb-wrap">
                    <button type="button" className="repeat-card-hit" onClick={() => onPreview(asResult)} aria-label={`Preview ${song.title}`}>
                      <div className="repeat-thumb">
                        <img src={song.thumbnailUrl} alt="" loading="lazy" decoding="async" />
                        <div className="repeat-scrim" aria-hidden="true" />
                        <span className="repeat-badge">{song.validPlayCount}×</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      className={`repeat-overlay-btn ${isAdded ? 'done' : ''}`}
                      aria-label={`Reserve ${song.title}`}
                      onClick={() => onReserve(asResult, false)}
                    >
                      {isAdded ? <IconCheck size={16} /> : <IconPlus size={16} />}
                    </button>
                  </div>
                  <button type="button" className="repeat-meta-hit" onClick={() => onPreview(asResult)}>
                    <div className="track-title" style={{ fontSize: '0.84rem' }}>{song.title}</div>
                    <div className="track-sub" style={{ fontSize: '0.73rem' }}>{song.channel}</div>
                  </button>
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
        <div className="song-list-surface">
          <div className="yt-compact-list">
            {displayedItems.map((r) => {
              const isAdded = Boolean(addedIds[r.videoId]);
              const fav = isUserFavorite(profile, r.videoId);
              const badges = getSongBadges(r, activeTracks, playedTracks);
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
                      {badges.map((badge) => <span className="pill-badge" key={badge}>{badge}</span>)}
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
        !loading && (
          <div className="hint-box" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span>No recommendations loaded right now.</span>
            <button
              type="button"
              className="chip active"
              onClick={() => {
                resetPipedCooldowns();
                setRefreshTick((n) => n + 1);
              }}
            >
              Retry
            </button>
          </div>
        )
      )}
      {activeMood !== 'Favorites' && items.length > 0 && <button type="button" className="see-more-btn" disabled={moreLoading || noMore} onClick={() => void loadMore()}>{moreLoading ? 'Loading…' : noMore ? 'No more results' : 'See More'}</button>}
    </>
  );
}
