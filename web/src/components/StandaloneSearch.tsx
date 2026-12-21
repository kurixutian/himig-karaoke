import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { formatDuration } from '../lib/format';
import { isUserFavorite, recordUserSearch, type UserProfileData } from '../lib/userProfile';
import { extractYouTubeVideoId, searchYouTubeBrowser } from '../lib/webYoutube';
import { IconCheck, IconClose, IconExternal, IconHeart, IconHeartFilled, IconPlus, IconSearch } from './Icons';
import { SongPreviewSheet } from './SongPreviewSheet';
import { YouTubeFeed } from './YouTubeFeed';

interface StandaloneSearchProps {
  canPickLocalFiles: boolean;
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
  ) => void;
  onAddLocalFiles: (files: FileList) => void;
}

export function StandaloneSearch({
  canPickLocalFiles,
  profile,
  onProfileUpdated,
  onToggleFavorite,
  onAddYouTube,
  onAddLocalFiles,
}: StandaloneSearchProps) {
  const [query, setQuery] = useState('');
  const [karaokeChip, setKaraokeChip] = useState(true);
  const [results, setResults] = useState<YouTubeResult[]>([]);
  const [searchedQuery, setSearchedQuery] = useState<string | null>(null);
  const [fallbackUrl, setFallbackUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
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
    onAddYouTube(
      track.videoId,
      track.title,
      track.channel,
      playNext,
      track.thumbnailUrl,
      track.durationSec,
    );
    markAdded(track.videoId);
  };

  const executeSearch = async (rawInput: string) => {
    const raw = rawInput.trim();
    if (!raw) return;

    setStatus(null);
    const directId = extractYouTubeVideoId(raw);
    if (directId) {
      onAddYouTube(
        directId,
        `YouTube (${directId})`,
        'Direct Link',
        false,
        `https://i.ytimg.com/vi/${directId}/hqdefault.jpg`,
      );
      setQuery('');
      setStatus('Reserved direct YouTube link.');
      return;
    }

    onProfileUpdated(recordUserSearch(raw));
    setSearchedQuery(raw);
    setLoading(true);
    setFallbackUrl(null);
    try {
      const res = await searchYouTubeBrowser(raw, karaokeChip);
      setResults(res.results);
      setFallbackUrl(res.fallbackUrl);
      if (res.results.length === 0) {
        setStatus(
          karaokeChip
            ? 'No karaoke-only matches found. Toggle "Karaoke" off or paste a YouTube karaoke link above.'
            : 'Search API busy. Open YouTube, copy a link, and paste it above.',
        );
      } else if (karaokeChip && res.filteredOutCount > 0) {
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

  const handleClearSearch = () => {
    setQuery('');
    setSearchedQuery(null);
    setResults([]);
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

  return (
    <div className="search-panel">
      <form className="search-bar-wrap" onSubmit={handleSubmit}>
        <IconSearch size={18} />
        <input
          type="search"
          placeholder="Search karaoke or paste YouTube link"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {searchedQuery && (
          <button type="button" className="icon-btn ghost" style={{ width: 32, height: 32 }} aria-label="Clear search" onClick={handleClearSearch}>
            <IconClose size={15} />
          </button>
        )}
        <button type="submit" className="primary" disabled={loading}>
          {loading ? '...' : 'Search'}
        </button>
      </form>

      <div className="source-chips">
        <button
          type="button"
          className={`chip ${karaokeChip ? 'active' : ''}`}
          onClick={() => setKaraokeChip((prev) => !prev)}
        >
          Karaoke {karaokeChip ? 'on' : 'off'}
        </button>
        {canPickLocalFiles && (
          <label className="chip" style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
            <IconPlus size={13} /> Local file
            <input
              type="file"
              multiple
              accept="video/*,audio/*"
              style={{ display: 'none' }}
              onChange={handleFiles}
            />
          </label>
        )}
      </div>

      {!searchedQuery ? (
        <YouTubeFeed
          profile={profile}
          addedIds={addedIds}
          onPreview={setPreview}
          onReserve={reserve}
          onToggleFavorite={onToggleFavorite}
          onQuickSearch={(term) => {
            setQuery(term);
            void executeSearch(term);
          }}
          onProfileUpdated={onProfileUpdated}
        />
      ) : (
        <>
          {status && <div className="hint-box">{status}</div>}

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
                      <button
                        type="button"
                        className="song-hit"
                        onClick={() => setPreview(r)}
                        title="Tap to preview before reserving"
                      >
                        <div className="song-thumb">
                          <img src={r.thumbnailUrl} alt="" loading="lazy" />
                          {r.durationSec ? <span className="song-dur">{formatDuration(r.durationSec)}</span> : null}
                        </div>
                        <div className="track-meta">
                          <div className="track-title">{r.title}</div>
                          <div className="track-sub">{r.channel} · Tap to preview</div>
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
