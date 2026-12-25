import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { formatDuration } from '../lib/format';
import { isUserFavorite, recordUserSearch, removeUserSearch, type UserProfileData } from '../lib/userProfile';
import {
  VOCAL_KEY_CHIPS,
  applyVocalKeyModifier,
  extractYouTubeVideoId,
  resetPipedCooldowns,
  searchYouTubeBrowser,
  type VocalKeyChipId,
} from '../lib/webYoutube';
import { IconCheck, IconClose, IconExternal, IconHeart, IconHeartFilled, IconPlus, IconSearch } from './Icons';
import { SongPreviewSheet } from './SongPreviewSheet';
import { YouTubeFeed } from './YouTubeFeed';
import { appendDeduplicated, getLocalArtistAffinity, getSongBadges, karaokeSuggestions, rankKaraokeResults } from '../lib/karaokeRanking';
import type { StandaloneTrack } from '../lib/webKaraoke';

interface StandaloneSearchProps {
  canPickLocalFiles: boolean;
  activeTracks?: StandaloneTrack[];
  playedTracks?: Array<{ videoId?: string; title: string }>;
  roomNowPlayingTitle?: string | null;
  pendingSearchQuery?: string | null;
  onConsumePendingSearch?: () => void;
  profile: UserProfileData;
  onProfileUpdated: (next: UserProfileData) => void;
  onToggleFavorite: (track: YouTubeResult) => void;
  onAddYouTube: (
    videoId: string,
    title: string,
    channel: string,
    playNext: boolean,
    thumbnailUrl?: string,
    durationSec?: number | null,
  ) => boolean;
  onAddLocalFiles: (files: FileList) => void;
}

export function StandaloneSearch({
  canPickLocalFiles,
  activeTracks = [],
  playedTracks = [],
  roomNowPlayingTitle,
  pendingSearchQuery,
  onConsumePendingSearch,
  profile,
  onProfileUpdated,
  onToggleFavorite,
  onAddYouTube,
  onAddLocalFiles,
}: StandaloneSearchProps) {
  const [query, setQuery] = useState('');
  const [karaokeChip, setKaraokeChip] = useState(true);
  const [vocalKey, setVocalKey] = useState<VocalKeyChipId | null>(null);
  const [results, setResults] = useState<YouTubeResult[]>([]);
  const [searchedQuery, setSearchedQuery] = useState<string | null>(null);
  const [filteredOutCount, setFilteredOutCount] = useState(0);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [preview, setPreview] = useState<YouTubeResult | null>(null);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const [liveSuggestions, setLiveSuggestions] = useState<string[]>([]);
  const [suggestionIndex, setSuggestionIndex] = useState(-1);
  const [moreLoading, setMoreLoading] = useState(false);
  const [searchPage, setSearchPage] = useState(0);
  const [searchCursor, setSearchCursor] = useState<string | null>(null);
  const [noMoreResults, setNoMoreResults] = useState(false);

  const markAdded = (videoId: string) => {
    setAddedIds((prev) => ({ ...prev, [videoId]: true }));
    window.setTimeout(() => {
      setAddedIds((prev) => {
        const next = { ...prev };
        delete next[videoId];
        return next;
      });
    }, 1800);
  };

  const reserve = (track: YouTubeResult, playNext: boolean) => {
    if (onAddYouTube(track.videoId, track.title, track.channel, playNext, track.thumbnailUrl, track.durationSec)) {
      markAdded(track.videoId);
    }
  };

  const executeSearch = async (rawInput: string, opts?: { karaokeOnly?: boolean; keyChip?: VocalKeyChipId | null }) => {
    const raw = rawInput.trim();
    if (!raw) return;

    const useKaraoke = opts?.karaokeOnly ?? karaokeChip;
    const useKey = opts?.keyChip !== undefined ? opts.keyChip : vocalKey;

    setSearchCursor(null);
    setStatus(null);
    setFilteredOutCount(0);
    const directId = extractYouTubeVideoId(raw);
    if (directId) {
      onAddYouTube(directId, `YouTube (${directId})`, 'Direct Link', false, `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`);
      setQuery('');
      setStatus('Reserved direct YouTube link.');
      return;
    }

    onProfileUpdated(recordUserSearch(raw));
    setSearchedQuery(raw);
    setLoading(true);
    setFallbackUrl(null);
    try {
      const effectiveQuery = applyVocalKeyModifier(raw, useKey);
      const res = await searchYouTubeBrowser(effectiveQuery, useKaraoke);
      const favoriteArtists = Object.values(profile.favorites).map((item) => item.channel);
      const frequentTitles = Object.values(profile.songs).filter((item) => item.validPlayCount > 0).map((item) => item.title);
      setResults(rankKaraokeResults(res.results, raw, favoriteArtists, frequentTitles, getLocalArtistAffinity(profile)));
      setSearchPage(0); setNoMoreResults(res.results.length === 0);
      setSearchCursor(res.nextPageToken);
      setFallbackUrl(res.fallbackUrl);
      setFilteredOutCount(useKaraoke ? res.filteredOutCount : 0);
      if (res.results.length === 0) {
        setStatus(
          useKaraoke
            ? 'No karaoke-only matches found. Tap "Show all results" or paste a YouTube link.'
            : 'Search API busy. Open YouTube, copy a link, and paste it above.',
        );
      } else if (useKaraoke && res.filteredOutCount > 0) {
        setStatus(`${res.results.length} karaoke tracks (hid ${res.filteredOutCount} non-karaoke videos).`);
      }
    } finally {
      setLoading(false);
    }
  };

  const seeMore = async () => {
    if (!searchedQuery || moreLoading || noMoreResults) return;
    setMoreLoading(true);
    const variants = karaokeSuggestions(searchedQuery);
    const nextQuery = variants[(searchPage + 1) % variants.length] ?? `${searchedQuery} karaoke`;
    try {
      const res = await searchYouTubeBrowser(searchCursor ? searchedQuery : `${nextQuery} ${searchPage + 1}`, karaokeChip, searchCursor);
      const favoriteArtists = Object.values(profile.favorites).map((item) => item.channel);
      const frequentTitles = Object.values(profile.songs).filter((item) => item.validPlayCount > 0).map((item) => item.title);
      const ranked = rankKaraokeResults(res.results, searchedQuery, favoriteArtists, frequentTitles, getLocalArtistAffinity(profile));
      const next = appendDeduplicated(results, ranked, (item) => item.videoId);
      setNoMoreResults(next.length === results.length);
      setSearchCursor(res.nextPageToken);
      setResults(next); setSearchPage((page) => page + 1);
    } catch { setNoMoreResults(true); }
    finally { setMoreLoading(false); }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void executeSearch(query);
  };

  useEffect(() => {
    const q = pendingSearchQuery?.trim();
    if (!q) return;
    setQuery(q);
    onConsumePendingSearch?.();
    void executeSearch(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingSearchQuery]);

  const handleClearSearch = () => {
    setQuery('');
    setSearchedQuery(null);
    setResults([]);
    setFilteredOutCount(0);
    setStatus(null);
    setFallbackUrl(null);
  };

  const handleFiles = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onAddLocalFiles(e.target.files);
      setStatus(`Added ${e.target.files.length} local file(s) to queue.`);
      e.target.value = '';
    }
  };

  const matchingSearches = searchFocused
    ? profile.searches
        .filter((s) => !query.trim() || s.query.toLowerCase().includes(query.trim().toLowerCase()))
        .slice(0, 6)
    : [];

  useEffect(() => {
    const q = query.trim();
    if (!searchFocused || q.length < 2) { setLiveSuggestions([]); return; }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const fallback = karaokeSuggestions(q);
      try {
        const response = await fetch(`https://suggestqueries-clients6.youtube.com/complete/search?client=firefox&ds=yt&q=${encodeURIComponent(q)}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Suggestion service unavailable');
        const payload: unknown = await response.json();
        const terms = Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1].filter((x): x is string => typeof x === 'string').slice(0, 5) : [];
        const clean = terms.flatMap((term) => karaokeSuggestions(term)).slice(0, 6);
        setLiveSuggestions(clean.length ? [...new Set(clean)] : fallback);
      } catch { if (!controller.signal.aborted) setLiveSuggestions(fallback); }
    }, 220);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, searchFocused]);
  const insightMatches = Object.values(profile.songs).filter((song) => query.trim() && song.title.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 4);
  const suggestionRows = [...new Set([...liveSuggestions, ...insightMatches.map((song) => song.title), ...matchingSearches.map((s) => s.query)])].slice(0, 10);
  const chooseSuggestion = (value: string) => { setQuery(value); setSearchFocused(false); setSuggestionIndex(-1); void executeSearch(value); };

  return (
    <div className="search-panel">
      <div className="search-autocomplete-wrap">
        <form className="search-bar-wrap" onSubmit={handleSubmit}>
          <IconSearch size={18} />
          <input
            type="search"
            placeholder="Search song, artist, or URL"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setSearchFocused(false)}
            aria-expanded={searchFocused && suggestionRows.length > 0}
            aria-controls="karaoke-suggestion-list"
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') { event.preventDefault(); setSuggestionIndex((i) => Math.min(i + 1, suggestionRows.length - 1)); }
              else if (event.key === 'ArrowUp') { event.preventDefault(); setSuggestionIndex((i) => Math.max(0, i - 1)); }
              else if (event.key === 'Enter' && suggestionIndex >= 0 && suggestionRows[suggestionIndex]) { event.preventDefault(); chooseSuggestion(suggestionRows[suggestionIndex]); }
              else if (event.key === 'Escape') setSearchFocused(false);
            }}
          />
          {(query.length > 0 || searchedQuery !== null) && (
            <button
              type="button"
              className="icon-btn ghost"
              aria-label="Clear search"
              onClick={handleClearSearch}
            >
              <IconClose size={16} />
            </button>
          )}
          <button type="submit" className="primary" disabled={loading}>
            {loading ? '...' : 'Search'}
          </button>
        </form>

        {searchFocused && suggestionRows.length > 0 && (
          <div id="karaoke-suggestion-list" className="search-dropdown karaoke-suggestions" role="listbox" aria-label="Karaoke suggestions">
            {suggestionRows.map((text, index) => {
              const insight = insightMatches.some((song) => song.title === text);
              const recent = matchingSearches.find((s) => s.query === text);
              return <div className={`search-dropdown-row ${suggestionIndex === index ? 'active' : ''}`} key={`${text}-${index}`}>
                <button
                  type="button"
                  className="search-dropdown-hit"
                  role="option"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => chooseSuggestion(text)}
                >
                  <IconSearch size={15} />
                  <span>{text}{insight && <small>From your Insights</small>}</span>
                </button>
                {recent && <button
                  type="button"
                  className="search-dropdown-del"
                  aria-label={`Remove ${text} from search history`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onProfileUpdated(removeUserSearch(text))}
                >
                  <IconClose size={14} />
                </button>}
              </div>;
            })}
            {matchingSearches.length > 0 && <button type="button" className="search-clear-recent" onMouseDown={(e) => e.preventDefault()} onClick={() => { for (const item of matchingSearches) onProfileUpdated(removeUserSearch(item.query)); }}>Clear recent searches</button>}
          </div>
        )}
      </div>

      <div className="chip-scroll-wrap">
        <div className="chip-scroll">
          <button
            type="button"
            className={`chip ${karaokeChip ? 'active' : ''}`}
            onClick={() => {
              const next = !karaokeChip;
              setKaraokeChip(next);
              if (searchedQuery) void executeSearch(searchedQuery, { karaokeOnly: next });
            }}
          >
            Karaoke {karaokeChip ? 'on' : 'off'}
          </button>
          {VOCAL_KEY_CHIPS.map((c) => {
            const active = vocalKey === c.id;
            return (
              <button
                key={c.id}
                type="button"
                className={`chip ${active ? 'active' : ''}`}
                onClick={() => {
                  const next = active ? null : c.id;
                  setVocalKey(next);
                  if (searchedQuery) void executeSearch(searchedQuery, { keyChip: next });
                }}
              >
                {c.label}
              </button>
            );
          })}
          {canPickLocalFiles && (
            <label className="chip" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
              <IconPlus size={13} /> Local file
              <input type="file" multiple accept="video/*,audio/*" style={{ display: 'none' }} onChange={handleFiles} />
            </label>
          )}
        </div>
      </div>

      {!searchedQuery ? (
        <YouTubeFeed
          profile={profile}
          activeTracks={activeTracks}
          playedTracks={playedTracks}
          addedIds={addedIds}
          roomNowPlayingTitle={roomNowPlayingTitle}
          onPreview={setPreview}
          onReserve={reserve}
          onToggleFavorite={onToggleFavorite}
          onProfileUpdated={onProfileUpdated}
        />
      ) : (
        <>
          {status && (
            <div className="hint-box" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span>{status}</span>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                {results.length === 0 && (
                  <button
                    type="button"
                    className="chip active"
                    onClick={() => {
                      resetPipedCooldowns();
                      void executeSearch(searchedQuery);
                    }}
                  >
                    Retry search
                  </button>
                )}
                {karaokeChip && (filteredOutCount > 0 || results.length === 0) && (
                  <button
                    type="button"
                    className="chip active"
                    onClick={() => {
                      setKaraokeChip(false);
                      void executeSearch(searchedQuery, { karaokeOnly: false });
                    }}
                  >
                    Show all results
                  </button>
                )}
              </div>
            </div>
          )}

          {fallbackUrl && results.length === 0 && (
            <a href={fallbackUrl} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
              <button type="button" style={{ width: '100%' }}>
                <IconExternal size={15} /> Open &ldquo;{searchedQuery}&rdquo; on YouTube
              </button>
            </a>
          )}

          {results.length > 0 && (
            <div className="card" style={{ padding: '0.35rem 0.75rem' }}>
              <div className="result-list">
                {results.map((r) => {
                  const isAdded = Boolean(addedIds[r.videoId]);
                  const fav = isUserFavorite(profile, r.videoId);
                  const badges = getSongBadges(r, activeTracks, playedTracks);
                  return (
                    <div className="song-row" key={r.id}>
                      <button type="button" className="song-hit" onClick={() => setPreview(r)} title="Tap to preview before reserving">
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
                        onClick={() => reserve(r, false)}
                      >
                        {isAdded ? <IconCheck size={18} /> : <IconPlus size={18} />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {results.length > 0 && <button type="button" className="see-more-btn" disabled={moreLoading || noMoreResults} onClick={() => void seeMore()}>{moreLoading ? 'Loading…' : noMoreResults ? 'No more results' : 'See More'}</button>}
        </>
      )}

      <SongPreviewSheet
        track={preview}
        canPlayNext
        isFavorite={preview ? isUserFavorite(profile, preview.videoId) : false}
        onToggleFavorite={onToggleFavorite}
        onClose={() => setPreview(null)}
        onReserve={reserve}
      />
    </div>
  );
}
