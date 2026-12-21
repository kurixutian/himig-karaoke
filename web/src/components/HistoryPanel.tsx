import { useEffect, useState } from 'react';
import type { HistoryResponse } from '@himig-karaoke/shared';
import { api } from '../lib/api';

interface HistoryPanelProps {
  token: string;
}

export function HistoryPanel({ token }: HistoryPanelProps) {
  const [data, setData] = useState<HistoryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setError(null);
    try {
      setData(await api.history(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load history');
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  if (error) return <div className="card"><div className="error-text">{error}</div></div>;
  if (!data) return <div className="card"><div className="hint-box">Loading session history...</div></div>;

  return (
    <div className="card">
      <div className="admin-row">
        <strong>Session History ({data.entries.length})</strong>
        <button type="button" onClick={() => void load()}>Refresh</button>
      </div>

      {data.topSingers.length > 0 && (
        <div>
          <div className="track-sub" style={{ marginBottom: '0.35rem' }}>Top Singers</div>
          <div className="source-chips">
            {data.topSingers.slice(0, 5).map((s) => (
              <span key={s.singerName} className="pill-badge ok">
                {s.singerName} · {s.count}
              </span>
            ))}
          </div>
        </div>
      )}

      {data.topSongs.length > 0 && (
        <div>
          <div className="track-sub" style={{ marginBottom: '0.35rem' }}>Top Songs</div>
          <div className="queue-list">
            {data.topSongs.slice(0, 5).map((s) => (
              <div className="track-row" key={s.trackId}>
                <div className="track-meta">
                  <div className="track-title">{s.title}</div>
                </div>
                <span className="pill-badge">{s.count}×</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div>
        <div className="track-sub" style={{ marginBottom: '0.35rem' }}>Recent</div>
        {data.entries.length === 0 ? (
          <div className="hint-box">No songs completed yet this session.</div>
        ) : (
          <div className="queue-list">
            {data.entries.slice(0, 15).map((e) => (
              <div className="track-row" key={`${e.itemId}-${e.completedAt}`}>
                <div className="track-meta">
                  <div className="track-title">{e.title}</div>
                  <div className="track-sub">
                    {e.singerName} · {e.failed ? 'Unavailable' : e.skipped ? 'Skipped' : 'Completed'}
                  </div>
                </div>
                {typeof e.score === 'number' && (
                  <span className="pill-badge ok">{e.score} pts</span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
