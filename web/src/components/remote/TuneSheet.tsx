import { useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import type { StandaloneTrack } from '../../lib/webKaraoke';
import { getSupportedTempoSteps } from '../../lib/youtubeApi';
import { IconClose } from '../Icons';

interface TuneSheetProps {
  open: boolean;
  current: StandaloneTrack | null;
  tempo: number;
  availableRates: number[];
  localPitch: number;
  onTempo: (tempo: number) => void;
  onLocalPitchChange: (pitch: number) => void;
  onClose: () => void;
}

export function TuneSheet({
  open,
  current,
  tempo,
  availableRates,
  localPitch,
  onTempo,
  onLocalPitchChange,
  onClose,
}: TuneSheetProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, sheetRef, onClose);

  if (!open) return null;

  const isLocal = current?.source === 'local';
  const tempoSteps = current
    ? getSupportedTempoSteps(current.source, availableRates)
    : getSupportedTempoSteps('youtube');

  return (
    <div
      className="preview-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Tempo and Key controls"
      onClick={onClose}
    >
      <div
        ref={sheetRef}
        className="preview-sheet"
        style={{ maxWidth: 420 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="preview-head">
          <div className="preview-head-meta">
            <div className="preview-title">Tempo &amp; Key</div>
            <div className="preview-sub">
              {isLocal ? 'Local file — fine tempo & pitch enabled' : 'YouTube stream — discrete playback speeds'}
            </div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close tune sheet" onClick={onClose}>
            <IconClose size={18} />
          </button>
        </div>

        <div className="tune-row">
          <strong>Tempo</strong>
          <div className="track-actions" style={{ flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            {tempoSteps.map((t) => (
              <button
                key={t}
                type="button"
                className={`chip ${tempo === t ? 'active' : ''}`}
                onClick={() => onTempo(t)}
              >
                {t}×
              </button>
            ))}
          </div>
        </div>

        <div className="tune-row">
          <strong>Key / Pitch</strong>
          {isLocal ? (
            <div className="track-actions">
              <button
                type="button"
                className="icon-btn"
                aria-label="Lower key"
                onClick={() => onLocalPitchChange(Math.max(-6, localPitch - 1))}
              >
                −
              </button>
              <span className="pill-badge tabular">{localPitch > 0 ? `+${localPitch}` : localPitch}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label="Raise key"
                onClick={() => onLocalPitchChange(Math.min(6, localPitch + 1))}
              >
                +
              </button>
            </div>
          ) : (
            <span className="pill-badge">Locked on YouTube</span>
          )}
        </div>

        {!isLocal && (
          <div className="hint-box">
            Live semitone pitch shifting needs direct audio access (Local files, Node host with ffmpeg, or the Android APK).
          </div>
        )}
      </div>
    </div>
  );
}
