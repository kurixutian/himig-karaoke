import { useEffect } from 'react';
import type { NoticeEvent } from '@himig-karaoke/shared';

interface ToastBannerProps {
  notice: NoticeEvent | null;
  onDismiss: () => void;
  onRetry?: (notice: NoticeEvent) => void;
  onSearchAlternate?: (notice: NoticeEvent) => void;
}

export function ToastBanner({
  notice,
  onDismiss,
  onRetry,
  onSearchAlternate,
}: ToastBannerProps) {
  useEffect(() => {
    if (!notice) return;
    const ms = Math.max(2500, notice.durationMs || 5000);
    const timer = window.setTimeout(onDismiss, ms);
    return () => window.clearTimeout(timer);
  }, [notice, onDismiss]);

  if (!notice) return null;

  return (
    <div className={`toast-banner ${notice.level}`} role="status" aria-live="polite">
      <div>{notice.message}</div>
      {notice.failedItem && (onRetry || onSearchAlternate) && (
        <div className="toast-actions">
          {onRetry && (
            <button type="button" className="primary" onClick={() => onRetry(notice)}>
              Retry
            </button>
          )}
          {onSearchAlternate && (
            <button type="button" onClick={() => onSearchAlternate(notice)}>
              Search Alternate
            </button>
          )}
          <button type="button" className="ghost" onClick={onDismiss}>
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
}
