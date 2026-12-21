import { useEffect } from 'react';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { formatDuration } from '../lib/format';
import { buildYouTubeEmbedUrl } from '../lib/webYoutube';
import { IconClose, IconHeart, IconHeartFilled, IconPlus } from './Icons';

interface SongPreviewSheetProps {
  track: YouTubeResult | null;
  canPlayNext: boolean;
  isFavorite?: boolean;
  onToggleFavorite?: (track: YouTubeResult) => void;
  onClose: () => void;
  onReserve: (track: YouTubeResult, playNext: boolean) => void;
}

export function SongPreviewSheet({
  track,
  canPlayNext,
  isFavorite = false,
  onToggleFavorite,
  onClose,
  onReserve,
}: SongPreviewSheetProps) {
  useEffect(() => {
    if (!track) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [track, onClose]);

  if (!track) return null;

  return (
    <div className="preview-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={`Preview ${track.title}`}>
      <div className="preview-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="preview-head">
          <div className="preview-head-meta">
            <div className="preview-title">{track.title}</div>
            <div className="preview-sub">
              {track.channel}
              {track.durationSec ? ` · ${formatDuration(track.durationSec)}` : ''}
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close preview" onClick={onClose}>
            <IconClose size={18} />
          </button>
        </div>

        <div className="preview-frame-wrap">
          <iframe
            key={track.videoId}
            title={`Preview: ${track.title}`}
            src={buildYouTubeEmbedUrl(track.videoId)}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        </div>

        <div className="preview-actions">
          {onToggleFavorite && (
            <button
              type="button"
              className={`icon-btn ${isFavorite ? 'tonal' : ''}`}
              aria-label={isFavorite ? 'Remove favorite' : 'Add to favorites'}
              onClick={() => onToggleFavorite(track)}
            >
              {isFavorite ? <IconHeartFilled size={17} /> : <IconHeart size={17} />}
            </button>
          )}
          {canPlayNext && (
            <button
              type="button"
              onClick={() => {
                onReserve(track, true);
                onClose();
              }}
            >
              Play Next
            </button>
          )}
          <button
            type="button"
            className="primary"
            style={{ flex: 1 }}
            onClick={() => {
              onReserve(track, false);
              onClose();
            }}
          >
            <IconPlus size={16} /> Reserve Song
          </button>
        </div>
      </div>
    </div>
  );
}
