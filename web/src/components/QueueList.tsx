import type { QueueItem } from '@himig-karaoke/shared';
import { formatDuration } from '../lib/format';
import { IconDown, IconMusic, IconTrash, IconUp } from './Icons';
import { ANIMAL_AVATARS } from '../lib/userIdentity';

export function canDeleteQueueItem(
  item: Pick<QueueItem, 'ownerClientId' | 'reservedByUid'>,
  currentClientId: string,
  canDeleteAll: boolean,
): boolean {
  const owner = item.reservedByUid ?? item.ownerClientId;
  return canDeleteAll || owner === currentClientId;
}

interface QueueListProps {
  items: QueueItem[];
  currentClientId: string;
  canManageAll: boolean;
  canDeleteAll?: boolean;
  canMoveOwn?: boolean;
  embedded?: boolean;
  onRemove: (itemId: string) => Promise<void>;
  onMove: (itemId: string, direction: -1 | 1) => Promise<void>;
}

export function QueueList({
  items,
  currentClientId,
  canManageAll,
  canDeleteAll,
  canMoveOwn = false,
  embedded = false,
  onRemove,
  onMove,
}: QueueListProps) {
  if (items.length === 0) {
    return <div className="hint-box">Queue is empty. Pick a song from Search.</div>;
  }

  const allowDeleteAll = canDeleteAll ?? canManageAll;

  const list = (
    <div className={embedded ? 'queue-list queue-list-embedded' : 'queue-list'}>
      {items.map((item, idx) => {
        const owner = item.reservedByUid ?? item.ownerClientId;
        const isOwn = owner === currentClientId;
        const canMove = canManageAll || (canMoveOwn && isOwn);
        const canDelete = canDeleteQueueItem(item, currentClientId, allowDeleteAll);
        return (
          <div className="song-row" key={item.itemId}>
            <div className="song-thumb" style={{ width: 64, height: 40 }}>
              {item.thumbnailUrl ? (
                <img src={item.thumbnailUrl} alt="" loading="lazy" decoding="async" />
              ) : (
                <IconMusic size={16} />
              )}
            </div>
            <div className="track-meta">
              <div className="track-title">
                {idx + 1}. {item.title}
              </div>
              <div className="track-sub">
                {ANIMAL_AVATARS.find((a) => a.id === item.reservedByAvatar)?.emoji ?? '🎤'} {item.reservedByName ?? item.singerName}
                {item.durationSec ? ` · ${formatDuration(item.durationSec)}` : ''}
                {item.resolveStatus === 'resolving' ? ' · Pre-loading' : ''}
                {item.resolveStatus === 'failed' ? ' · Unavailable' : ''}
              </div>
            </div>
            {(canMove || canDelete) && (
              <div className="track-actions">
                {canMove && (
                  <>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={idx === 0}
                      aria-label="Move up"
                      onClick={() => void onMove(item.itemId, -1)}
                    >
                      <IconUp size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={idx === items.length - 1}
                      aria-label="Move down"
                      onClick={() => void onMove(item.itemId, 1)}
                    >
                      <IconDown size={16} />
                    </button>
                  </>
                )}
                {canDelete && (
                  <button
                    type="button"
                    className="icon-btn danger"
                    aria-label="Remove"
                    onClick={() => void onRemove(item.itemId)}
                  >
                    <IconTrash size={15} />
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  if (embedded) {
    return list;
  }

  return (
    <div className="card" style={{ padding: '0.35rem 0.75rem' }}>
      {list}
    </div>
  );
}
