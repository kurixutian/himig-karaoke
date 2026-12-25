import { useRef, useState } from 'react';
import type { QueueItem, YouTubeResult } from '@himig-karaoke/shared';
import { useFocusTrap } from '../hooks/useFocusTrap';
import type { UserProfileData, UserSongStat } from '../lib/userProfile';
import { FavoritesCachedSection } from './FavoritesCachedSection';
import { IconClose, IconMusic } from './Icons';
import { QueueList } from './QueueList';
import { StandaloneSearch } from './StandaloneSearch';

interface SongSidebarProps {
  open: boolean;
  onClose: () => void;
  canPickLocalFiles: boolean;
  profile: UserProfileData;
  activeTracks?: Array<{ videoId?: string; title: string }>;
  playedTracks?: Array<{ videoId?: string; title: string }>;
  onProfileUpdated: (next: UserProfileData) => void;
  onToggleFavorite: (track: YouTubeResult) => void;
  onTogglePin?: (track: { videoId: string; title: string; channel: string; thumbnailUrl?: string; durationSec?: number | null; source?: 'youtube' | 'local' }) => void;
  onReserveCached?: (stat: UserSongStat) => void;
  onPreview: (track: YouTubeResult) => void;
  onAddYouTube: (
    videoId: string,
    title: string,
    channel: string,
    playNext: boolean,
    thumbnailUrl?: string,
    durationSec?: number | null,
  ) => boolean;
  onAddLocalFiles: (files: FileList) => void;
  queueItems: QueueItem[];
  currentClientId?: string;
  canManageAll?: boolean;
  canDeleteAll?: boolean;
  canMoveOwn?: boolean;
  onRemoveQueueItem: (id: string) => Promise<void>;
  onMoveQueueItem: (id: string, dir: -1 | 1) => Promise<void>;
}

export function SongSidebar({
  open,
  onClose,
  canPickLocalFiles,
  profile,
  activeTracks = [],
  playedTracks = [],
  onProfileUpdated,
  onToggleFavorite,
  onTogglePin,
  onReserveCached,
  onPreview,
  onAddYouTube,
  onAddLocalFiles,
  queueItems,
  currentClientId = 'host',
  canManageAll = true,
  canDeleteAll,
  canMoveOwn = false,
  onRemoveQueueItem,
  onMoveQueueItem,
}: SongSidebarProps) {
  const [tab, setTab] = useState<'songs' | 'saved' | 'queue'>('songs');
  const asideRef = useRef<HTMLElement | null>(null);
  useFocusTrap(open, asideRef, onClose);

  if (!open) return null;

  return (
    <div
      className="song-sidebar-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Choose a song"
    >
      <aside ref={asideRef} className="song-sidebar" onClick={(e) => e.stopPropagation()}>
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
              activeTracks={activeTracks as never}
              playedTracks={playedTracks}
              onProfileUpdated={onProfileUpdated}
              onToggleFavorite={onToggleFavorite}
              onAddYouTube={onAddYouTube}
              onAddLocalFiles={onAddLocalFiles}
            />
          )}

          {tab === 'saved' && (
            <FavoritesCachedSection
              profile={profile}
              activeTracks={activeTracks}
              playedTracks={playedTracks}
              onPreview={onPreview}
              onReserve={(r) =>
                onAddYouTube(r.videoId, r.title, r.channel, false, r.thumbnailUrl, r.durationSec)
              }
              onReserveCached={onReserveCached}
              onToggleFavorite={onToggleFavorite}
              onTogglePin={onTogglePin}
              onProfileUpdated={onProfileUpdated}
            />
          )}

          {tab === 'queue' && (
            <QueueList
              items={queueItems}
              currentClientId={currentClientId}
              canManageAll={canManageAll}
              canDeleteAll={canDeleteAll}
              canMoveOwn={canMoveOwn}
              onRemove={onRemoveQueueItem}
              onMove={onMoveQueueItem}
            />
          )}
        </div>
      </aside>
    </div>
  );
}
