import { useState, type ChangeEvent, type FormEvent } from 'react';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { formatDuration } from '../lib/format';
import { extractYouTubeVideoId, searchYouTubeBrowser } from '../lib/webYoutube';

interface StandaloneSearchProps {
  canPickLocalFiles: boolean;
  onAddYouTube: (videoId: string, title: string, channel: string, playNext: boolean) => void;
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = query.trim();
    if (!raw) return;

    setStatus(null);
    const directId = extractYouTubeVideoId(raw);
    if (directId) {
      onAddYouTube(directId, `YouTube Video (${directId})`, 'Direct Link', false);
      setQuery('');
      setStatus('Added YouTube video to queue!');
      return;
    }

    setLoading(true);
    setFallbackUrl(null);
    try {
      const res = await searchYouTubeBrowser(raw, karaokeChip);
      setResults(res.results);
      setFallbackUrl(res.fallbackUrl);
      if (res.results.length === 0) {
        setStatus('Live search API busy — tap "Open on YouTube", copy a video link, and paste it above.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleFiles = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onAddLocalFiles(e.target.files);
      setStatus(`Added ${e.target.files.length} local file(s) to queue!`);
      e.target.value = '';
    }
  };

  return (
    <div className="card">
      <div className="source-chips">
        <button
          type="button"
          className={`chip ${karaokeChip ? 'active' : ''}`}
          onClick={() => setKaraokeChip((prev) => !prev)}
        >
          + karaoke {karaokeChip ? '✓' : ''}
        </button>
        {canPickLocalFiles && (
          <label className="chip" style={{ cursor: 'pointer', display: 'inline-block' }}>
            + Local MP4 / MP3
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

      <form className="search-controls" onSubmit={(e) => void handleSubmit(e)}>
        <input
          type="search"
          placeholder="Search song or paste YouTube URL / ID..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button type="submit" className="primary" disabled={loading}>
          {loading ? '...' : 'Go'}
        </button>
      </form>

      {status && <div className="hint-box">{status}</div>}

      {fallbackUrl && results.length === 0 && (
        <a href={fallbackUrl} target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
          <button type="button" style={{ width: '100%' }}>
            Open &ldquo;{query}&rdquo; on YouTube (copy link &amp; paste above)
          </button>
        </a>
      )}

      {results.length > 0 && (
        <div className="result-list">
          {results.map((r) => (
            <div className="track-row" key={r.id}>
              <div className="track-meta">
                <div className="track-title">{r.title}</div>
                <div className="track-sub">
                  {r.channel} · {formatDuration(r.durationSec)}
                </div>
              </div>
              <div className="track-actions">
                <button
                  type="button"
                  onClick={() => onAddYouTube(r.videoId, r.title, r.channel, true)}
                >
                  Next
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => onAddYouTube(r.videoId, r.title, r.channel, false)}
                >
                  + Queue
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
