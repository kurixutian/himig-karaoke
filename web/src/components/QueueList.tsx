import type { QueueItem } from '@himig-karaoke/shared';
import { formatDuration } from '../lib/format';

interface QueueListProps {
  items: QueueItem[];
  currentClientId: string;
  canManageAll: boolean;
  onRemove: (itemId: string) => Promise<void>;
  onMove: (itemId: string, direction: -1 | 1) => Promise<void>;
}

export function QueueList({
  items,
  currentClientId,
  canManageAll,
  onRemove,
  onMove,
}: QueueListProps) {
  if (items.length === 0) {
    return (
      <div className="card">
        <div className="hint-box">Queue is empty. Search and add a song to get singing!</div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="queue-list">
        {items.map((item, idx) => {
          const isOwn = item.ownerClientId === currentClientId;
          const canEdit = isOwn || canManageAll;
          return (
            <div className="track-row" key={item.itemId}>
              <div className="track-meta">
                <div className="track-title">
                  {idx + 1}. {item.title}
                </div>
                <div className="track-sub">
                  {item.singerName} · {item.source === 'youtube' ? 'YouTube' : 'Local'} ·{' '}
                  {formatDuration(item.durationSec)}
                  {item.resolveStatus === 'resolving' ? ' · Pre-loading...' : ''}
                  {item.resolveStatus === 'ready' && item.source === 'youtube' ? ' · Ready' : ''}
                  {item.resolveStatus === 'failed' ? ' · Unavailable' : ''}
                </div>
              </div>
              {canEdit && (
                <div className="track-actions">
                  {canManageAll && (
                    <>
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label="Move up"
                        onClick={() => void onMove(item.itemId, -1)}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        disabled={idx === items.length - 1}
                        aria-label="Move down"
                        onClick={() => void onMove(item.itemId, 1)}
                      >
                        ↓
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="danger"
                    aria-label="Remove"
                    onClick={() => void onRemove(item.itemId)}
                  >
                    ✕
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
