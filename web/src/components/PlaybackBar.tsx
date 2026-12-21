import {
  PITCH_MAX,
  PITCH_MIN,
  type Capabilities,
  type PlaybackState,
} from '@himig-karaoke/shared';
import { formatDuration, formatPitch } from '../lib/format';
import type { PlayerCommandType, VocalChannelMode } from '@himig-karaoke/shared';

const NEXT_VOCAL: Record<VocalChannelMode, VocalChannelMode> = {
  both: 'left',
  left: 'right',
  right: 'both',
};

const VOCAL_LABELS: Record<VocalChannelMode, string> = {
  both: 'Stereo',
  left: 'Vocal L',
  right: 'Vocal R',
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
          <div className="track-meta">
            <div className="track-title">
              {item ? item.title : 'Idle — Waiting for songs'}
            </div>
            <div className="track-sub">
              {item
                ? `${item.singerName} · ${formatDuration(playback.positionSec)} / ${formatDuration(playback.durationSec)}`
                : 'Scan QR or pick a song from Search'}
            </div>
          </div>
          <span className="pill-badge">{formatPitch(playback.pitch)}</span>
        </div>

        <div className="playback-row">
          <div className="track-actions">
            <button
              type="button"
              disabled={!canControl || !item}
              onClick={() => void onCommand('restart')}
            >
              ↺
            </button>
            <button
              type="button"
              className="primary"
              disabled={!canControl || !item}
              onClick={() => void onCommand('toggle')}
            >
              {playback.isPlaying ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              disabled={!canControl || !item}
              onClick={() => void onCommand('skip')}
            >
              Skip
            </button>
          </div>

          <div className="track-actions">
            {capabilities.vocalToggle && (
              <button
                type="button"
                disabled={!canControl || !item}
                title="Cycle stereo / left / right channel for multiplex KTV tracks"
                onClick={() =>
                  void onCommand('vocal_channel', NEXT_VOCAL[playback.vocalChannel ?? 'both'])
                }
              >
                {VOCAL_LABELS[playback.vocalChannel ?? 'both']}
              </button>
            )}
            <button
              type="button"
              disabled={!canControl || !capabilities.pitchShift || playback.pitch <= PITCH_MIN}
              title={capabilities.pitchShift ? 'Lower key' : 'Pitch shift requires ffmpeg + librubberband'}
              onClick={() => void onCommand('pitch', playback.pitch - 1)}
            >
              Key −
            </button>
            <button
              type="button"
              disabled={!canControl || !capabilities.pitchShift || playback.pitch >= PITCH_MAX}
              title={capabilities.pitchShift ? 'Raise key' : 'Pitch shift requires ffmpeg + librubberband'}
              onClick={() => void onCommand('pitch', playback.pitch + 1)}
            >
              Key +
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
