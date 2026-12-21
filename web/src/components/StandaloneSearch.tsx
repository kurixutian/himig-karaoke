import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { formatDuration } from '../lib/format';
import { extractYouTubeVideoId, searchYouTubeBrowser } from '../lib/webYoutube';
import { IconCheck, IconExternal, IconPlus, IconSearch } from './Icons';
import { SongPreviewSheet } from './SongPreviewSheet';

interface StandaloneSearchProps {
  canPickLocalFiles: boolean;
  onAddYouTube: (videoId: string, title: string, channel: string, playNext: boolean, thumbnailUrl?: string) => void;
  onAddLocalFiles: (files: FileList) => void;
}

export function StandaloneSearch({
  canPickLocalFiles,
  onAddYouTube,
  onAddLocalFiles,
}: StandaloneSearchProps) {
  const [query, setQuery] = useState('');
  const [karaokeChip, setKaraokeChip] = useState(true);
  const [results, setResults] = useState<YouTubeResult[]>([]);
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
    onAddYouTube(track.videoId, track.title, track.channel, playNext, track.thumbnailUrl);
    markAdded(track.videoId);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = query.trim();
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
        setStatus(`Showing ${res.results.length} karaoke tracks (hid ${res.filteredOutCount} non-karaoke videos).`);
      }
    } finally {
      setLoading(false);
    }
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
      <form className="search-bar-wrap" onSubmit={(e) => void handleSubmit(e)}>
        <IconSearch size={18} />
        <input
          type="search"
          placeholder="Search song or paste YouTube link"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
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

      {status && <div className="hint-box">{status}</div>}

      {fallbackUrl && results.length === 0 && (
        <a href={fallbackUrl} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
          <button type="button" style={{ width: '100%' }}>
            <IconExternal size={15} /> Open &ldquo;{query}&rdquo; on YouTube
          </button>
        </a>
      )}

      {results.length > 0 && (
        <div className="card" style={{ padding: '0.35rem 0.75rem' }}>
          <div className="result-list">
            {results.map((r) => {
              const isAdded = Boolean(addedIds[r.videoId]);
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
                      {r.durationSec ? (
                        <span className="song-dur">{formatDuration(r.durationSec)}</span>
                      ) : null}
                    </div>
                    <div className="track-meta">
                      <div className="track-title">{r.title}</div>
                      <div className="track-sub">{r.channel} · Tap to preview</div>
                    </div>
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

      <SongPreviewSheet
        track={preview}
        canPlayNext
        onClose={() => setPreview(null)}
        onReserve={reserve}
      />
    </div>
  );
}
