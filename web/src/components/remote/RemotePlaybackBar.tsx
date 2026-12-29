import type { KaraokeCommand } from '../../adapters/karaokeTransport';
import { formatDuration } from '../../lib/format';
import type { StandaloneTrack } from '../../lib/webKaraoke';
import { IconMusic, IconPause, IconPlay, IconRestart, IconSearch, IconSkip, IconSliders } from '../Icons';

interface RemotePlaybackBarProps {
  current: StandaloneTrack | null;
  roomCode: string;
  activeTab?: 'search' | 'queue' | 'history' | 'host';
  isPlaying: boolean;
  positionSec: number;
  durationSec: number;
  tuneOpen: boolean;
  onOpenTune: () => void;
  onBrowse: () => void;
  onCommand: (cmd: KaraokeCommand) => void;
  onExpand?: () => void;
}

export function RemotePlaybackBar({
  current,
  roomCode,
  activeTab,
  isPlaying,
  positionSec,
  durationSec,
  tuneOpen,
  onOpenTune,
  onBrowse,
  onCommand,
  onExpand,
}: RemotePlaybackBarProps) {
  const pct = durationSec > 0 ? Math.min(100, Math.max(0, (positionSec / durationSec) * 100)) : 0;

  return (
    <div className="playback-bar">
      {current && durationSec > 0 && (
        <div className="playback-progress-track" aria-hidden="true">
          <div className="playback-progress-fill" style={{ transform: `scaleX(${(pct / 100).toFixed(4)})` }} />
        </div>
      )}
      <div className="playback-inner">
        <div className="playback-row">
          <button type="button" className="now-thumb" aria-label="Expand now playing" onClick={onExpand}>
            {current?.thumbnailUrl ? (
              <img src={current.thumbnailUrl} alt="" decoding="async" />
            ) : current?.videoId ? (
              <img src={`https://i.ytimg.com/vi/${current.videoId}/hqdefault.jpg`} alt="" decoding="async" />
            ) : (
              <IconMusic size={14} />
            )}
          </button>
          <div className="track-meta">
            <div className="track-title" style={{ WebkitLineClamp: 1 }}>
              {current ? current.title : 'Ready to sing'}
            </div>
            <div className="track-sub tabular">
              {current
                ? durationSec > 0
                  ? `${current.singerName} · ${formatDuration(positionSec)} / ${formatDuration(durationSec)}`
                  : current.singerName
                : `Room ${roomCode}`}
            </div>
          </div>
          <div className="track-actions">
            {current ? (
              <>
                <button
                  type="button"
                  className={`icon-btn playback-secondary-action ${tuneOpen ? 'tonal' : ''}`}
                  aria-label="Tempo and pitch"
                  title="Tempo & Key"
                  onClick={onOpenTune}
                >
                  <IconSliders size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn playback-secondary-action"
                  aria-label="Restart"
                  onClick={() => onCommand('restart')}
                >
                  <IconRestart size={16} />
                </button>
                <button
                  type="button"
                  className="icon-btn tonal"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  onClick={() => onCommand('toggle')}
                >
                  {isPlaying ? <IconPause size={16} /> : <IconPlay size={16} />}
                </button>
                <button
                  type="button"
                  className="primary"
                  style={{ minHeight: 42, padding: '0 0.85rem', fontSize: '0.84rem' }}
                  onClick={() => onCommand('skip')}
                >
                  <IconSkip size={15} /> Next
                </button>
              </>
            ) : activeTab !== 'search' ? (
              <button
                type="button"
                className="primary"
                style={{ minHeight: 42, padding: '0 0.95rem', fontSize: '0.84rem' }}
                onClick={onBrowse}
              >
                <IconSearch size={15} /> Browse
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
