import { useEffect, useRef } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { IconMic } from './Icons';

export interface GuestTurnAlert {
  kind: 'next' | 'now';
  title: string;
}

interface GuestTurnModalProps {
  alert: GuestTurnAlert | null;
  onDismiss: () => void;
  onRestart?: () => void;
  onSkip?: () => void;
}

export function GuestTurnModal({ alert, onDismiss, onRestart, onSkip }: GuestTurnModalProps) {
  const sheetRef = useRef<HTMLElement | null>(null);
  useFocusTrap(Boolean(alert), sheetRef, onDismiss);

  useEffect(() => {
    if (!alert) return;
    try {
      navigator.vibrate?.(alert.kind === 'now' ? [120, 60, 120] : [80]);
    } catch {
      // ignore unsupported or blocked vibration
    }
  }, [alert]);

  if (!alert) return null;

  const isNow = alert.kind === 'now';

  return (
    <div
      className="phase4-overlay"
      role="alertdialog"
      aria-modal="true"
      aria-label={isNow ? "It's your turn to sing" : "You're up next"}
      onClick={onDismiss}
    >
      <section
        ref={sheetRef}
        className="phase4-sheet guest-turn-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className={`guest-turn-icon ${isNow ? 'now' : 'next'}`} aria-hidden="true">
          <IconMic size={26} />
        </div>
        <span className="pill-badge ok">{isNow ? 'Now Playing' : 'Up Next'}</span>
        <h2>{isNow ? "It's your turn!" : "You're up next!"}</h2>
        <p className="guest-turn-song">{alert.title}</p>
        <p className="track-sub">
          {isNow
            ? 'Head to the mic — your song is starting on the stage.'
            : 'Get ready! Your song plays right after the current track.'}
        </p>
        {isNow && (onRestart || onSkip) && (
          <div className="guest-turn-actions">
            {onRestart && (
              <button type="button" onClick={onRestart}>
                Restart
              </button>
            )}
            {onSkip && (
              <button type="button" onClick={onSkip}>
                Skip
              </button>
            )}
          </div>
        )}
        <button type="button" className="primary guest-turn-cta" onClick={onDismiss}>
          {isNow ? "Let's Sing" : 'Got it'}
        </button>
      </section>
    </div>
  );
}
