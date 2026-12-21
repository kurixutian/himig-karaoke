import { useEffect, useState, type FormEvent } from 'react';
import type { Capabilities, LocalTrack, YouTubeResult } from '@himig-karaoke/shared';
import { api } from '../lib/api';
import { formatDuration } from '../lib/format';
import { SongbookKeypad } from './SongbookKeypad';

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
  const [source, setSource] = useState<'youtube' | 'local' | 'keypad'>(capabilities.youtube ? 'youtube' : 'local');
  const [query, setQuery] = useState('');
  const [karaokeChip, setKaraokeChip] = useState(true);
  const [ytResults, setYtResults] = useState<YouTubeResult[]>([]);
  const [localResults, setLocalResults] = useState<LocalTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    <div className="card">
      <div className="source-chips">
        <button
          type="button"
          className={`chip ${source === 'youtube' ? 'active' : ''}`}
          onClick={() => setSource('youtube')}
        >
          YouTube {capabilities.youtube ? '' : '(offline)'}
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
            title="Append 'karaoke' automatically to avoid full-vocal music videos"
          >
            + karaoke {karaokeChip ? '✓' : ''}
          </button>
        )}
      </div>

      {source === 'keypad' ? (
        <SongbookKeypad token={token} onQueueLocal={onQueueLocal} />
      ) : (
      <>
      <form className="search-controls" onSubmit={handleSubmit}>
        <input
          type="search"
          placeholder={
            source === 'youtube' ? 'Search song or artist...' : 'Search local title, artist, or #songbook...'
          }
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="primary" disabled={loading}>
          {loading ? '...' : 'Go'}
        </button>
      </form>

      {source === 'youtube' && !capabilities.youtube && (
        <div className="hint-box">
          YouTube search is disabled because <strong>yt-dlp</strong> is not installed on this host.
          Switch to <strong>Local</strong> to play MP4/MKV/audio files.
        </div>
      )}

      {error && <div className="error-text">{error}</div>}

      <div className="result-list">
        {source === 'youtube' &&
          ytResults.map((track) => (
            <div className="track-row" key={track.id}>
              <div className="track-meta">
                <div className="track-title">{track.title}</div>
                <div className="track-sub">
                  {track.channel} · {formatDuration(track.durationSec)}
                </div>
              </div>
              <div className="track-actions">
                {canPlayNext && (
                  <button type="button" onClick={() => void onQueueYouTube(track, true)}>
                    Next
                  </button>
                )}
                <button type="button" className="primary" onClick={() => void onQueueYouTube(track, false)}>
                  + Queue
                </button>
              </div>
            </div>
          ))}

        {source === 'local' &&
          localResults.map((track) => (
            <div className="track-row" key={track.id}>
              <div className="track-meta">
                <div className="track-title">
                  {track.songbookNumber ? `#${track.songbookNumber} ` : ''}
                  {track.title}
                </div>
                <div className="track-sub">
                  {track.artist} · {track.ext.replace('.', '').toUpperCase()}
                </div>
              </div>
              <div className="track-actions">
                {canPlayNext && (
                  <button type="button" onClick={() => void onQueueLocal(track, true)}>
                    Next
                  </button>
                )}
                <button type="button" className="primary" onClick={() => void onQueueLocal(track, false)}>
                  + Queue
                </button>
              </div>
            </div>
          ))}

        {!loading && source === 'local' && localResults.length === 0 && (
          <div className="hint-box">No local songs found in the host media folder yet.</div>
        )}
      </div>
      </>
      )}
    </div>
  );
}
