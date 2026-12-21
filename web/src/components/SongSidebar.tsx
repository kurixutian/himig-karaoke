import { useEffect, useState } from 'react';
import type { QueueItem, YouTubeResult } from '@himig-karaoke/shared';
import type { UserProfileData } from '../lib/userProfile';
import { FavoritesCachedSection } from './FavoritesCachedSection';
import { IconClose, IconMusic } from './Icons';
import { QueueList } from './QueueList';
import { StandaloneSearch } from './StandaloneSearch';

interface SongSidebarProps {
  open: boolean;
  onClose: () => void;
  canPickLocalFiles: boolean;
  profile: UserProfileData;
  onProfileUpdated: (next: UserProfileData) => void;
  onToggleFavorite: (track: YouTubeResult) => void;
  onPreview: (track: YouTubeResult) => void;
  onAddYouTube: (
    videoId: string,
    title: string,
    channel: string,
    playNext: boolean,
    thumbnailUrl?: string,
    durationSec?: number | null,
  ) => void;
  onAddLocalFiles: (files: FileList) => void;
  queueItems: QueueItem[];
  onRemoveQueueItem: (id: string) => Promise<void>;
  onMoveQueueItem: (id: string, dir: -1 | 1) => Promise<void>;
}

export function SongSidebar({
  open,
  onClose,
  canPickLocalFiles,
  profile,
  onProfileUpdated,
  onToggleFavorite,
  onPreview,
  onAddYouTube,
  onAddLocalFiles,
  queueItems,
  onRemoveQueueItem,
  onMoveQueueItem,
}: SongSidebarProps) {
  const [tab, setTab] = useState<'songs' | 'saved' | 'queue'>('songs');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="song-sidebar-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Choose a song"
    >
      <aside className="song-sidebar" onClick={(e) => e.stopPropagation()}>
        <div className="song-sidebar-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <IconMusic size={18} />
            <strong>Songs</strong>
          </div>
          <button type="button" className="icon-btn" aria-label="Close song sidebar" onClick={onClose}>
            <IconClose size={18} />
          </button>
        </div>

        <nav className="tab-bar" style={{ padding: '0 0.9rem' }}>
          <button type="button" className={tab === 'songs' ? 'active' : ''} onClick={() => setTab('songs')}>
            Browse
          </button>
          <button type="button" className={tab === 'saved' ? 'active' : ''} onClick={() => setTab('saved')}>
            Saved
          </button>
          <button type="button" className={tab === 'queue' ? 'active' : ''} onClick={() => setTab('queue')}>
            Queue ({queueItems.length})
          </button>
        </nav>

        <div className="song-sidebar-body">
          {tab === 'songs' && (
            <StandaloneSearch
              canPickLocalFiles={canPickLocalFiles}
              profile={profile}
              onProfileUpdated={onProfileUpdated}
              onToggleFavorite={onToggleFavorite}
              onAddYouTube={onAddYouTube}
              onAddLocalFiles={onAddLocalFiles}
            />
          )}

          {tab === 'saved' && (
            <FavoritesCachedSection
              profile={profile}
              onPreview={onPreview}
              onReserve={(r) =>
                onAddYouTube(r.videoId, r.title, r.channel, false, r.thumbnailUrl, r.durationSec)
              }
              onToggleFavorite={onToggleFavorite}
            />
          )}

          {tab === 'queue' && (
            <QueueList
              items={queueItems}
              currentClientId="browser"
              canManageAll
              onRemove={onRemoveQueueItem}
              onMove={onMoveQueueItem}
            />
          )}
        </div>
      </aside>
    </div>
  );
}
