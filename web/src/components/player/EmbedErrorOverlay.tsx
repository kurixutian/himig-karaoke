import { useEffect, useState } from 'react';
import type { ClassifiedYouTubeError } from '../../lib/youtubeApi';
import { IconExternal, IconSkip } from '../Icons';

interface EmbedErrorOverlayProps {
  error: ClassifiedYouTubeError;
  videoId?: string;
  hasNext: boolean;
  onSkip: () => void;
  onRetry?: () => void;
}

export function EmbedErrorOverlay({
  error,
  videoId,
  hasNext,
  onSkip,
  onRetry,
}: EmbedErrorOverlayProps) {
  const [countdown, setCountdown] = useState(hasNext ? 5 : 0);
  const [cancelled, setCancelled] = useState(false);

  useEffect(() => {
    setCountdown(hasNext ? 5 : 0);
    setCancelled(false);
  }, [error.code, videoId, hasNext]);

  useEffect(() => {
    if (!hasNext || cancelled) return;
    if (countdown <= 0) {
      onSkip();
      return;
    }
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [hasNext, cancelled, countdown, onSkip]);

  return (
    <div className="himig-error-overlay" role="alert">
      <h3>{error.title}</h3>
      <p>{error.detail}</p>
      {videoId && (error.code === 100 || error.code === 101 || error.code === 150) && (
        <p style={{ color: 'var(--muted)', fontSize: '0.8rem' }}>Hidden from future searches.</p>
      )}
      {hasNext && !cancelled && (
        <p style={{ color: 'var(--muted)', fontSize: '0.8rem' }}>
          Skipping to next song in <strong className="tabular">{countdown}s</strong>…
        </p>
      )}
      <div className="himig-error-actions">
        <button type="button" className="primary" onClick={onSkip}>
          <IconSkip size={15} /> Skip Now
        </button>
        {error.canRetry && onRetry && (
          <button type="button" onClick={onRetry}>
            Retry
          </button>
        )}
        {videoId && (
          <a
            href={`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`}
            target="_blank"
            rel="noreferrer"
            style={{ textDecoration: 'none' }}
          >
            <button type="button">
              <IconExternal size={15} /> Open on YouTube
            </button>
          </a>
        )}
        {hasNext && !cancelled && (
          <button type="button" className="ghost" onClick={() => setCancelled(true)}>
            Cancel auto-skip
          </button>
        )}
      </div>
    </div>
  );
}
