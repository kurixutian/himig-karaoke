import { useEffect, useState, type FormEvent } from 'react';
import type { Capabilities, LocalTrack, YouTubeResult } from '@himig-karaoke/shared';
import { api } from '../lib/api';
import { formatDuration } from '../lib/format';
import { IconCheck, IconMusic, IconPlus, IconSearch } from './Icons';
import { SongbookKeypad } from './SongbookKeypad';
import { SongPreviewSheet } from './SongPreviewSheet';

interface SearchPanelProps {
  token: string;
  capabilities: Capabilities;
  singerName: string;
  canPlayNext: boolean;
  onQueueLocal: (track: LocalTrack, playNext: boolean) => Promise<void>;
  onQueueYouTube: (track: YouTubeResult, playNext: boolean) => Promise<void>;
  externalSearchQuery?: string | null;
  onConsumeExternalQuery?: () => void;
}

export function SearchPanel({
  token,
  capabilities,
  canPlayNext,
  onQueueLocal,
  onQueueYouTube,
  externalSearchQuery,
  onConsumeExternalQuery,
}: SearchPanelProps) {
  const [source, setSource] = useState<'youtube' | 'local' | 'keypad'>(
    capabilities.youtube ? 'youtube' : 'local',
  );
  const [query, setQuery] = useState('');
  const [karaokeChip, setKaraokeChip] = useState(true);
  const [ytResults, setYtResults] = useState<YouTubeResult[]>([]);
  const [localResults, setLocalResults] = useState<LocalTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<YouTubeResult | null>(null);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});

  const markAdded = (id: string) => {
    setAddedIds((prev) => ({ ...prev, [id]: true }));
    window.setTimeout(() => {
      setAddedIds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }, 1800);
  };

  const runSearch = async (term: string, targetSource: 'youtube' | 'local') => {
    setError(null);
    setLoading(true);
    try {
      if (targetSource === 'local') {
        const res = await api.library(token, term);
        setLocalResults(res.tracks);
      } else {
        if (!term.trim()) {
          setYtResults([]);
          return;
        }
        const res = await api.youtubeSearch(token, term, karaokeChip);
        setYtResults(res.results);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (source === 'local') {
      void runSearch(query, 'local');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);

  useEffect(() => {
    if (!externalSearchQuery) return;
    setSource('youtube');
    setQuery(externalSearchQuery);
    onConsumeExternalQuery?.();
    if (capabilities.youtube) {
      void runSearch(externalSearchQuery, 'youtube');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalSearchQuery]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (source === 'keypad') return;
    void runSearch(query, source);
  };

  return (
    <div className="search-panel">
      {source !== 'keypad' && (
        <form className="search-bar-wrap" onSubmit={handleSubmit}>
          <IconSearch size={18} />
          <input
            type="search"
            placeholder={
              source === 'youtube' ? 'Search song or artist' : 'Title, artist, or #songbook'
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="submit" className="primary" disabled={loading}>
            {loading ? '...' : 'Search'}
          </button>
        </form>
      )}

      <div className="source-chips">
        <button
          type="button"
          className={`chip ${source === 'youtube' ? 'active' : ''}`}
          onClick={() => setSource('youtube')}
        >
          YouTube{capabilities.youtube ? '' : ' (off)'}
        </button>
        <button
          type="button"
          className={`chip ${source === 'local' ? 'active' : ''}`}
          onClick={() => setSource('local')}
        >
          Local ({capabilities.localTrackCount})
        </button>
        <button
          type="button"
          className={`chip ${source === 'keypad' ? 'active' : ''}`}
          onClick={() => setSource('keypad')}
        >
          # Keypad
        </button>
        {source === 'youtube' && (
          <button
            type="button"
            className={`chip ${karaokeChip ? 'active' : ''}`}
            onClick={() => setKaraokeChip((prev) => !prev)}
          >
            Karaoke {karaokeChip ? 'on' : 'off'}
          </button>
        )}
      </div>

      {source === 'keypad' ? (
        <div className="card">
          <SongbookKeypad token={token} onQueueLocal={onQueueLocal} />
        </div>
      ) : (
        <>
          {source === 'youtube' && !capabilities.youtube && (
            <div className="hint-box">
              YouTube search needs <strong>yt-dlp</strong> on the host. Use <strong>Local</strong> for MP4/MKV/audio files.
            </div>
          )}

          {error && <div className="error-text">{error}</div>}

          {source === 'youtube' && ytResults.length > 0 && (
            <div className="card" style={{ padding: '0.35rem 0.75rem' }}>
              <div className="result-list">
                {ytResults.map((track) => {
                  const isAdded = Boolean(addedIds[track.id]);
                  return (
                    <div className="song-row" key={track.id}>
                      <button
                        type="button"
                        className="song-hit"
                        onClick={() => setPreview(track)}
                        title="Tap to preview before reserving"
                      >
                        <div className="song-thumb">
                          <img src={track.thumbnailUrl} alt="" loading="lazy" decoding="async" />
                          {track.durationSec ? (
                            <span className="song-dur">{formatDuration(track.durationSec)}</span>
                          ) : null}
                        </div>
                        <div className="track-meta">
                          <div className="track-title">{track.title}</div>
                          <div className="track-sub">{track.channel} · Tap to preview</div>
                        </div>
                      </button>
                      <button
                        type="button"
                        className={`reserve-btn ${isAdded ? 'done' : ''}`}
                        aria-label={isAdded ? `Added ${track.title}` : `Reserve ${track.title}`}
                        onClick={() => {
                          void onQueueYouTube(track, false);
                          markAdded(track.id);
                        }}
                      >
                        {isAdded ? <IconCheck size={18} /> : <IconPlus size={18} />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {source === 'local' && localResults.length > 0 && (
            <div className="card" style={{ padding: '0.35rem 0.75rem' }}>
              <div className="result-list">
                {localResults.map((track) => {
                  const isAdded = Boolean(addedIds[track.id]);
                  return (
                    <div className="song-row" key={track.id}>
                      <div className="song-hit" style={{ cursor: 'default' }}>
                        <div className="song-thumb" style={{ width: 52, height: 42 }}>
                          <IconMusic size={18} />
                        </div>
                        <div className="track-meta">
                          <div className="track-title">
                            {track.songbookNumber ? `#${track.songbookNumber} ` : ''}
                            {track.title}
                          </div>
                          <div className="track-sub">
                            {track.artist} · {track.ext.replace('.', '').toUpperCase()}
                          </div>
                        </div>
                      </div>
                      <div className="track-actions">
                        {canPlayNext && (
                          <button type="button" onClick={() => void onQueueLocal(track, true)}>
                            Next
                          </button>
                        )}
                        <button
                          type="button"
                          className={`reserve-btn ${isAdded ? 'done' : ''}`}
                          aria-label={`Reserve ${track.title}`}
                          onClick={() => {
                            void onQueueLocal(track, false);
                            markAdded(track.id);
                          }}
                        >
                          {isAdded ? <IconCheck size={18} /> : <IconPlus size={18} />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!loading && source === 'local' && localResults.length === 0 && (
            <div className="hint-box">No local songs indexed yet.</div>
          )}
        </>
      )}

      <SongPreviewSheet
        track={preview}
        canPlayNext={canPlayNext}
        onClose={() => setPreview(null)}
        onReserve={(track, playNext) => {
          void onQueueYouTube(track, playNext);
          markAdded(track.id);
        }}
      />
    </div>
  );
}
