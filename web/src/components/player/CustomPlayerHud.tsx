import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { formatDuration } from '../../lib/format';
import {
  IconForward10,
  IconMaximize,
  IconMinimize,
  IconPause,
  IconPlay,
  IconRestart,
  IconRewind10,
  IconSkip,
  IconVolume,
  IconVolumeMute,
} from '../Icons';

interface CustomPlayerHudProps {
  title: string;
  singerName: string;
  nextTrackTitle?: string | null;
  nextTrackBy?: string | null;
  queueCount?: number;
  isPlaying: boolean;
  isBuffering: boolean;
  needsUserTap: boolean;
  currentSec: number;
  durationSec: number;
  tempo: number;
  pitch: number;
  volume: number;
  muted: boolean;
  isFullscreen: boolean;
  fullscreenSupported?: boolean;
  topExtra?: ReactNode;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onRestart: () => void;
  onSkip: () => void;
  onVolumeChange: (vol01: number) => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
}

const AUTO_HIDE_MS = 3500;

export function CustomPlayerHud({
  title,
  singerName,
  nextTrackTitle,
  nextTrackBy,
  queueCount = 0,
  isPlaying,
  isBuffering,
  needsUserTap,
  currentSec,
  durationSec,
  tempo,
  pitch,
  volume,
  muted,
  isFullscreen,
  fullscreenSupported = true,
  topExtra,
  onTogglePlay,
  onSeek,
  onRestart,
  onSkip,
  onVolumeChange,
  onToggleMute,
  onToggleFullscreen,
}: CustomPlayerHudProps) {
  const [visible, setVisible] = useState(true);
  const [draggingSec, setDraggingSec] = useState<number | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastShownAtRef = useRef(0);

  const pinned = !isPlaying || isBuffering || needsUserTap || draggingSec !== null;

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current !== null) clearTimeout(hideTimerRef.current);
    if (pinned) return;
    hideTimerRef.current = setTimeout(() => {
      setVisible(false);
    }, AUTO_HIDE_MS);
  }, [pinned]);

  useEffect(() => {
    if (pinned) {
      setVisible(true);
      if (hideTimerRef.current !== null) clearTimeout(hideTimerRef.current);
      return;
    }
    scheduleHide();
    return () => {
      if (hideTimerRef.current !== null) clearTimeout(hideTimerRef.current);
    };
  }, [pinned, scheduleHide]);

  const reveal = useCallback(() => {
    setVisible((prev) => {
      if (!prev) lastShownAtRef.current = Date.now();
      return true;
    });
    scheduleHide();
  }, [scheduleHide]);

  // Also wake HUD on mouse movement anywhere while in fullscreen.
  useEffect(() => {
    if (!isFullscreen) return;
    const onMove = () => reveal();
    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('mousemove', onMove, { passive: true });
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('mousemove', onMove);
    };
  }, [isFullscreen, reveal]);

  const shown = pinned || visible;
  const displaySec = draggingSec ?? currentSec;
  const maxDur = durationSec > 0 ? durationSec : 0;
  const upcomingLabel = queueCount === 1 ? '1 song next' : `${queueCount} songs next`;

  return (
    <>
      <div
        className={`himig-queue-ticker${shown ? ' hud-shown' : ''}`}
        aria-label="Upcoming queue summary"
        aria-hidden={shown}
      >
        <span className="himig-queue-ticker-count tabular">
          <span className="himig-queue-ticker-dot" aria-hidden="true" />
          {upcomingLabel}
        </span>
        <span className="himig-queue-ticker-next">
          {nextTrackTitle ? (
            <>
              <span className="himig-queue-ticker-title">Next: <strong>{nextTrackTitle}</strong></span>
              {nextTrackBy ? <span className="himig-queue-ticker-by">· {nextTrackBy}</span> : null}
            </>
          ) : (
            'No next song'
          )}
        </span>
      </div>

      {!needsUserTap && (
        <div
          className="himig-hud-shield"
          aria-hidden="true"
          onPointerMove={reveal}
          onMouseMove={reveal}
          onClick={() => {
            if (!shown) {
              reveal();
            } else if (!pinned && Date.now() - lastShownAtRef.current > 350) {
              setVisible(false);
            }
          }}
        />
      )}

      <div
        className={`himig-hud ${shown ? 'visible' : ''}`}
        onPointerMove={reveal}
        onFocusCapture={reveal}
      >
        <div className="himig-hud-top">
          <div className="himig-hud-top-actions">
            {topExtra}
            {fullscreenSupported && (
              <button
                type="button"
                className="himig-hud-btn"
                aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                onClick={onToggleFullscreen}
              >
                {isFullscreen ? <IconMinimize size={18} /> : <IconMaximize size={18} />}
              </button>
            )}
          </div>
          <div className="himig-hud-meta">
            <div className="himig-hud-title">{title}</div>
            <div className="himig-hud-sub">
              <span>{singerName}</span>
              {tempo !== 1 && <span className="himig-hud-badge">{tempo}×</span>}
              {pitch !== 0 && (
                <span className="himig-hud-badge">{pitch > 0 ? `+${pitch}` : pitch} key</span>
              )}
            </div>
          </div>
        </div>

        <div className="himig-hud-center">
          {needsUserTap ? (
            <button
              type="button"
              className="himig-hud-start-cta"
              onClick={onTogglePlay}
            >
              <IconPlay size={18} /> Tap to Start Singing
            </button>
          ) : (
            <>
              <button
                type="button"
                className="himig-hud-btn"
                aria-label="Back 10 seconds"
                onClick={() => {
                  onSeek(Math.max(0, currentSec - 10));
                  reveal();
                }}
              >
                <IconRewind10 size={18} />
              </button>
              <button
                type="button"
                className="himig-hud-play"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                onClick={() => {
                  onTogglePlay();
                  reveal();
                }}
              >
                {isPlaying ? <IconPause size={24} /> : <IconPlay size={24} />}
              </button>
              <button
                type="button"
                className="himig-hud-btn"
                aria-label="Forward 10 seconds"
                onClick={() => {
                  const target = maxDur > 0 ? Math.min(maxDur, currentSec + 10) : currentSec + 10;
                  onSeek(target);
                  reveal();
                }}
              >
                <IconForward10 size={18} />
              </button>
            </>
          )}
        </div>

        <div className="himig-hud-bottom">
          <div className="himig-hud-controls-capsule">
            <div className="himig-scrubber-row">
              <span className="himig-time">{formatDuration(displaySec)}</span>
              <input
                type="range"
                className="himig-scrubber"
                aria-label="Seek position"
                min={0}
                max={maxDur || 1}
                step={1}
                disabled={maxDur <= 0}
                value={Math.min(displaySec, maxDur || 1)}
                onPointerDown={() => setDraggingSec(displaySec)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setDraggingSec(val);
                }}
                onPointerUp={(e) => {
                  const val = Number((e.target as HTMLInputElement).value);
                  setDraggingSec(null);
                  onSeek(val);
                  reveal();
                }}
                onPointerCancel={() => setDraggingSec(null)}
                onBlur={() => setDraggingSec(null)}
                onKeyUp={(e) => {
                  const val = Number((e.target as HTMLInputElement).value);
                  setDraggingSec(null);
                  onSeek(val);
                }}
              />
              <span className="himig-time">{formatDuration(maxDur || null)}</span>
            </div>

            <div className="himig-hud-controls">
              <div className="himig-hud-group">
                <button
                  type="button"
                  className="himig-hud-btn"
                  aria-label="Restart song"
                  onClick={() => {
                    onRestart();
                    reveal();
                  }}
                >
                  <IconRestart size={17} />
                </button>
                <button
                  type="button"
                  className="himig-hud-btn"
                  aria-label={muted ? 'Unmute' : 'Mute'}
                  onClick={() => {
                    onToggleMute();
                    reveal();
                  }}
                >
                  {muted || volume === 0 ? <IconVolumeMute size={17} /> : <IconVolume size={17} />}
                </button>
                <input
                  type="range"
                  className="himig-vol-slider"
                  aria-label="Volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                />
              </div>

              <button
                type="button"
                className="himig-hud-btn"
                aria-label="Next song"
                onClick={onSkip}
              >
                <IconSkip size={16} /> Next
              </button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
