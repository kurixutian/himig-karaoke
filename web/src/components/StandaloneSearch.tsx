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

interface StandaloneSearchProps {
  canPickLocalFiles: boolean;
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
      setResults(res.results);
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

        {matchingSearches.length > 0 && (
          <div className="search-dropdown" role="listbox" aria-label="Recent searches">
            {matchingSearches.map((s) => (
              <div className="search-dropdown-row" key={s.query}>
                <button
                  type="button"
                  className="search-dropdown-hit"
                  role="option"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setQuery(s.query);
                    setSearchFocused(false);
                    void executeSearch(s.query);
                  }}
                >
                  <IconSearch size={15} />
                  <span>{s.query}</span>
                </button>
                <button
                  type="button"
                  className="search-dropdown-del"
                  aria-label={`Remove ${s.query} from search history`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onProfileUpdated(removeUserSearch(s.query))}
                >
                  <IconClose size={14} />
                </button>
              </div>
            ))}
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
