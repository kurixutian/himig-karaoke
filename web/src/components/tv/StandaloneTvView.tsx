import { useEffect, useState, type MutableRefObject, type ReactNode } from 'react';
import type { ReactionEvent } from '@himig-karaoke/shared';
import type { KaraokeCommand } from '../../adapters/karaokeTransport';
import type { StandaloneState } from '../../lib/webKaraoke';
import { IconMusic, IconQr } from '../Icons';
import { ReactionStack } from '../ReactionStack';
import { StandaloneStage, type PlaybackProgressInfo } from './StandaloneStage';
import { TvClock } from './TvClock';
import { RoomGovernanceControls } from '../remote/RoomGovernanceControls';
import { openHostControls } from '../../lib/hostTvPresentation';

interface StandaloneTvViewProps {
  state: StandaloneState;
  qrUrl: string;
  qrDataUrl: string;
  peerStatus: string;
  localPitch: number;
  reactions: ReactionEvent[];
  videoRef: MutableRefObject<HTMLVideoElement | null>;
  onEnded: () => void;
  onPlayingChange: (playing: boolean) => void;
  onPlaybackProgress: (info: PlaybackProgressInfo) => void;
  onAvailableRates: (rates: number[]) => void;
  onCommand: (cmd: KaraokeCommand) => void;
  onCloseOverlays: () => void;
  onOpenScanner: () => void;
  onNavigate: (path: string) => void;
  floating?: boolean;
  sidebarSearch?: ReactNode;
  sidebarQueue?: ReactNode;
  maxSongsPerGuest: number | null;
  maxGuests: number | null;
  allowMultipleReserves: boolean;
  onGovernanceChange: (values: { maxSongsPerGuest?: number | null; maxGuests?: number | null; allowMultipleReserves?: boolean }) => void;
}

export function StandaloneTvView({
  state,
  qrUrl,
  qrDataUrl,
  peerStatus,
  localPitch,
  reactions,
  videoRef,
  onEnded,
  onPlayingChange,
  onPlaybackProgress,
  onAvailableRates,
  onCommand,
  onCloseOverlays,
  onOpenScanner,
  onNavigate,
  floating = false,
  sidebarSearch,
  sidebarQueue,
  maxSongsPerGuest,
  maxGuests,
  allowMultipleReserves,
  onGovernanceChange,
}: StandaloneTvViewProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'search' | 'queue' | 'qr' | 'governance'>('search');
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;

      if (e.key === 'Escape') {
        onCloseOverlays();
      } else if ((e.key === ' ' || e.key === 'MediaPlayPause') && state.current) {
        e.preventDefault();
        onCommand('toggle');
      } else if ((e.key === 'ArrowRight' || e.key === 'MediaTrackNext') && state.current) {
        onCommand('skip');
      } else if ((e.key === 'ArrowLeft' || e.key === 'MediaTrackPrevious') && state.current) {
        onCommand('restart');
      } else if (e.key.toLowerCase() === 's') {
        setSidebarOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.current, onCommand, onCloseOverlays]);

  if (floating && !state.current) return null;

  return (
    <div className={`tv-root ${floating ? 'tv-root-floating' : ''}`}>
      {state.current ? (
        <div className="tv-video-stage">
          <StandaloneStage
            current={state.current}
            nextTrack={state.queue[0] ?? null}
            hasNext={state.queue.length > 0}
            isPlaying={state.isPlaying}
            tempo={state.tempo}
            localPitch={localPitch}
            seekSeq={state.seekSeq}
            seekTargetSec={state.seekTargetSec}
            initialPositionSec={state.positionSec ?? 0}
            minimalDock={floating}
            videoRef={videoRef}
            onEnded={onEnded}
            onSkip={() => onCommand('skip')}
            onTogglePlay={() => onCommand('toggle')}
            onPlayingChange={onPlayingChange}
            onPlaybackProgress={onPlaybackProgress}
            onAvailableRates={onAvailableRates}
            topExtra={floating ? undefined : (
              <>
                <span className="himig-hud-badge" style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem' }}>
                  Room {state.roomCode}
                </span>
                <button type="button" className="himig-hud-btn" onClick={() => setSidebarOpen((open) => !open)}>
                  <IconMusic size={15} /> Songs
                </button>
                <button type="button" className="himig-hud-btn" onClick={() => openHostControls(onNavigate)}>
                  Controls
                </button>
              </>
            )}
          >
            {!floating && <ReactionStack reactions={reactions} />}
            {!floating && sidebarOpen && <aside className="fullscreen-host-sidebar" aria-label="Host room sidebar">
              <button type="button" className="sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar">×</button>
              <nav className="fullscreen-sidebar-tabs" aria-label="Host sidebar sections">
                <button type="button" aria-pressed={sidebarTab === 'search'} onClick={() => setSidebarTab('search')}>Search &amp; Reserve</button>
                <button type="button" aria-pressed={sidebarTab === 'queue'} onClick={() => setSidebarTab('queue')}>Queue</button>
                <button type="button" aria-pressed={sidebarTab === 'qr'} onClick={() => setSidebarTab('qr')}>Room QR</button>
                <button type="button" aria-pressed={sidebarTab === 'governance'} onClick={() => setSidebarTab('governance')}>Room Governance</button>
              </nav>
              <div className="fullscreen-sidebar-body">
                {sidebarTab === 'search' ? sidebarSearch : sidebarTab === 'queue' ? sidebarQueue : sidebarTab === 'qr' ? <div className="sidebar-qr"><img src={qrDataUrl} alt={`QR code for room ${state.roomCode}`} /><strong>{state.roomCode}</strong></div> : <section className="card" aria-label="Room Governance"><h2>Room Governance</h2><RoomGovernanceControls maxSongsPerGuest={maxSongsPerGuest} maxGuests={maxGuests} allowMultipleReserves={allowMultipleReserves} onChange={onGovernanceChange} /></section>}
              </div>
            </aside>}
          </StandaloneStage>
          {floating && <div className="tv-dock-controls" aria-label="Floating player controls">
            <button type="button" onClick={() => onNavigate('/tv')} aria-label="Expand back to Stage">Expand</button>
            <button type="button" onClick={() => onCommand('toggle')} aria-label={state.isPlaying ? 'Pause' : 'Play'}>{state.isPlaying ? 'Pause' : 'Play'}</button>
            <button type="button" onClick={() => onCommand('skip')} aria-label="Next song" disabled={state.queue.length === 0}>Next</button>
          </div>}
        </div>
      ) : (
        <div className="tv-splash">
          <div>
            <h1 className="tv-brand-title">Himig <span>Karaoke</span></h1>
            <TvClock />
            <div className="tv-code-block">
              <div className="tv-code-label">Scan QR or enter room code</div>
              <div className="tv-room-code">{state.roomCode}</div>
              <div className="tv-url-line">{qrUrl.split('?')[0]}</div>
            </div>
            <p className={`tv-wifi-hint ${peerStatus.startsWith('P2P Ready') ? 'ready' : ''}`}>{peerStatus}</p>
            <div className="track-actions">
              <button type="button" className="primary" onClick={() => onNavigate('/remote')}>
                <IconMusic size={16} /> Songs
              </button>
              <button type="button" onClick={() => openHostControls(onNavigate)}>
                Controls
              </button>
              <button type="button" onClick={onOpenScanner}>
                <IconQr size={16} /> Scan QR
              </button>
            </div>
          </div>
          <div className="tv-qr-panel">
            <div className="tv-qr-frame">
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt="QR code to join karaoke room"
                  style={{ width: '100%', height: '100%', display: 'block' }}
                />
              )}
            </div>
            <div className="tv-up-next-box">
              <h3>Up Next ({state.queue.length})</h3>
              {state.queue.length > 0 ? (
                state.queue.slice(0, 4).map((q, idx) => (
                  <div className="tv-up-next-item" key={q.id}>
                    {idx + 1}. {q.singerName} — {q.title}
                  </div>
                ))
              ) : (
                <div className="tv-up-next-item" style={{ color: 'var(--muted)' }}>
                  Scan QR or tap Add Songs to start!
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      {!state.current && <ReactionStack reactions={reactions} />}
    </div>
  );
}
