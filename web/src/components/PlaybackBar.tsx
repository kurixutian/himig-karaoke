import {
  PITCH_MAX,
  PITCH_MIN,
  type Capabilities,
  type PlaybackState,
  type PlayerCommandType,
  type VocalChannelMode,
} from '@himig-karaoke/shared';
import { formatDuration, formatPitch } from '../lib/format';
import { IconMusic, IconPause, IconPlay, IconRestart, IconSkip } from './Icons';

const NEXT_VOCAL: Record<VocalChannelMode, VocalChannelMode> = {
  both: 'left',
  left: 'right',
  right: 'both',
};

const VOCAL_LABELS: Record<VocalChannelMode, string> = {
  both: 'ST',
  left: 'L',
  right: 'R',
};

interface PlaybackBarProps {
  playback: PlaybackState;
  capabilities: Capabilities;
  canControl: boolean;
  onCommand: (command: PlayerCommandType, value?: number | string) => Promise<void>;
}

export function PlaybackBar({ playback, capabilities, canControl, onCommand }: PlaybackBarProps) {
  const item = playback.currentItem;

  return (
    <div className="playback-bar">
      <div className="playback-inner">
        <div className="playback-row">
          <div className="now-thumb">
            {item?.thumbnailUrl ? <img src={item.thumbnailUrl} alt="" decoding="async" /> : <IconMusic size={14} />}
          </div>
          <div className="track-meta">
            <div className="track-title" style={{ WebkitLineClamp: 1 }}>
              {item ? item.title : 'Ready to sing'}
            </div>
            <div className="track-sub tabular">
              {item
                ? `${item.singerName} · ${formatDuration(playback.positionSec)} / ${formatDuration(playback.durationSec)}`
                : 'Pick a song from Search'}
            </div>
          </div>
          <div className="track-actions">
            <button
              type="button"
              className="icon-btn"
              disabled={!canControl || !item}
              aria-label="Restart"
              onClick={() => void onCommand('restart')}
            >
              <IconRestart size={16} />
            </button>
            <button
              type="button"
              className="icon-btn primary"
              disabled={!canControl || !item}
              aria-label={playback.isPlaying ? 'Pause' : 'Play'}
              onClick={() => void onCommand('toggle')}
            >
              {playback.isPlaying ? <IconPause size={16} /> : <IconPlay size={16} />}
            </button>
            <button
              type="button"
              className="icon-btn"
              disabled={!canControl || !item}
              aria-label="Skip"
              onClick={() => void onCommand('skip')}
            >
              <IconSkip size={16} />
            </button>
          </div>
        </div>

        {(capabilities.pitchShift || capabilities.vocalToggle) && item && (
          <div className="playback-row" style={{ fontSize: '0.78rem' }}>
            <span className="pill-badge">{formatPitch(playback.pitch)}</span>
            <div className="track-actions">
              {capabilities.vocalToggle && (
                <button
                  type="button"
                  style={{ padding: '0.24rem 0.52rem', fontSize: '0.74rem' }}
                  disabled={!canControl}
                  onClick={() =>
                    void onCommand('vocal_channel', NEXT_VOCAL[playback.vocalChannel ?? 'both'])
                  }
                >
                  {VOCAL_LABELS[playback.vocalChannel ?? 'both']}
                </button>
              )}
              {capabilities.pitchShift && (
                <>
                  <button
                    type="button"
                    style={{ padding: '0.24rem 0.55rem', fontSize: '0.78rem' }}
                    disabled={!canControl || playback.pitch <= PITCH_MIN}
                    onClick={() => void onCommand('pitch', playback.pitch - 1)}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    style={{ padding: '0.24rem 0.55rem', fontSize: '0.78rem' }}
                    disabled={!canControl || playback.pitch >= PITCH_MAX}
                    onClick={() => void onCommand('pitch', playback.pitch + 1)}
                  >
                    +
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
