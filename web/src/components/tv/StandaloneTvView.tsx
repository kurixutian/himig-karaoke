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
  onOpenAdBlocker?: () => void;
  onNavigate: (path: string) => void;
  sidebarSearch?: ReactNode;
  sidebarQueue?: ReactNode;
  sidebarHistory?: ReactNode;
  maxSongsPerGuest: number | null;
  maxGuests: number | null;
  allowMultipleReserves: boolean;
  autoPlayNext?: boolean;
  onGovernanceChange: (values: { maxSongsPerGuest?: number | null; maxGuests?: number | null; allowMultipleReserves?: boolean; autoPlayNext?: boolean }) => void;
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
  onOpenAdBlocker,
  onNavigate,
  sidebarSearch,
  sidebarQueue,
  sidebarHistory,
  maxSongsPerGuest,
  maxGuests,
  allowMultipleReserves,
  autoPlayNext = true,
  onGovernanceChange,
}: StandaloneTvViewProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'search' | 'queue' | 'history' | 'qr' | 'governance'>('search');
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

  return (
    <div className="tv-root">
      {state.current ? (
        <div className={`tv-video-stage${sidebarOpen ? ' host-sidebar-open' : ''}`}>
          <StandaloneStage
            current={state.current}
            nextTrack={state.queue[0] ?? null}
            queueCount={state.queue.length}
            hasNext={state.queue.length > 0}
            isPlaying={state.isPlaying}
            tempo={state.tempo}
            localPitch={localPitch}
            seekSeq={state.seekSeq}
            seekTargetSec={state.seekTargetSec}
            initialPositionSec={state.positionSec ?? 0}
            videoRef={videoRef}
            onEnded={onEnded}
            onSkip={() => onCommand('skip')}
            onTogglePlay={() => onCommand('toggle')}
            onPlayingChange={onPlayingChange}
            onPlaybackProgress={onPlaybackProgress}
            onAvailableRates={onAvailableRates}
            topExtra={
              <>
                <span className="himig-hud-badge himig-hud-room-pill">
                  Room {state.roomCode}
                </span>
                <button type="button" className="himig-hud-btn" onClick={() => setSidebarOpen((open) => !open)}>
                  <IconMusic size={15} /> Songs
                </button>
                <button type="button" className="himig-hud-btn" onClick={() => openHostControls(onNavigate)}>
                  Controls
                </button>
              </>
            }
          >
            <ReactionStack reactions={reactions} />
          </StandaloneStage>
          {sidebarOpen && <aside className="fullscreen-host-sidebar" aria-label="Host room sidebar">
            <div className="fullscreen-sidebar-head">
              <div>
                <strong>Room Menu</strong>
                <span className="sidebar-room-sub tabular">Room {state.roomCode}</span>
              </div>
              <button type="button" className="sidebar-close" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar">×</button>
            </div>
            <nav className="fullscreen-sidebar-tabs" aria-label="Host sidebar sections">
              <button type="button" aria-pressed={sidebarTab === 'search'} onClick={() => setSidebarTab('search')}>Search</button>
              <button type="button" aria-pressed={sidebarTab === 'queue'} onClick={() => setSidebarTab('queue')}>Queue</button>
              <button type="button" aria-pressed={sidebarTab === 'history'} onClick={() => setSidebarTab('history')}>History</button>
              <button type="button" aria-pressed={sidebarTab === 'qr'} onClick={() => setSidebarTab('qr')}>QR</button>
              <button type="button" aria-pressed={sidebarTab === 'governance'} onClick={() => setSidebarTab('governance')}>Rules</button>
            </nav>
            <div className="fullscreen-sidebar-body">
              {sidebarTab === 'search' ? sidebarSearch : sidebarTab === 'queue' ? sidebarQueue : sidebarTab === 'history' ? (sidebarHistory ?? <div className="hint-box">No songs played yet this session.</div>) : sidebarTab === 'qr' ? <div className="sidebar-qr"><img src={qrDataUrl} alt={`QR code for room ${state.roomCode}`} /><strong>{state.roomCode}</strong></div> : <section className="sidebar-governance" aria-label="Room Rules"><h2>Room Rules</h2><RoomGovernanceControls maxSongsPerGuest={maxSongsPerGuest} maxGuests={maxGuests} allowMultipleReserves={allowMultipleReserves} autoPlayNext={autoPlayNext} onChange={onGovernanceChange} />{onOpenAdBlocker && <button type="button" className="btn-secondary" onClick={onOpenAdBlocker}>Ad-Blocker Guide</button>}</section>}
            </div>
            {sidebarTab !== 'qr' && qrDataUrl && (
              <div className="sidebar-footer-qr">
                <div>
                  <span className="micro-label">Scan to join</span>
                  <div className="tabular sidebar-footer-code">Room {state.roomCode}</div>
                </div>
                <img src={qrDataUrl} alt={`QR code for room ${state.roomCode}`} />
              </div>
            )}
          </aside>}
        </div>
      ) : (
        <div className="tv-splash">
          <div>
            <div className="tv-brand-head">
              <span className="brand-mark tv-brand-mark">
                <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="Himig Karaoke" />
              </span>
              <div>
                <h1 className="tv-brand-title">Himig <span>Karaoke</span></h1>
                <TvClock />
              </div>
            </div>
            <div className="tv-code-block">
              <div className="tv-code-label">Scan QR or enter room code</div>
              <div className="tv-code-row">
                <div className="tv-room-code">{state.roomCode}</div>
                <div className="tv-url-line">{qrUrl.split('?')[0].replace(/^https?:\/\//, '')}</div>
              </div>
            </div>
            <p className={`tv-wifi-hint ${peerStatus.startsWith('P2P Ready') ? 'ready' : ''}`}>{peerStatus}</p>
            <div className="tv-lobby-actions">
              <button type="button" className="primary" onClick={() => onNavigate('/remote')}>
                <IconMusic size={16} /> Songs
              </button>
              <button type="button" onClick={() => openHostControls(onNavigate)}>
                Controls
              </button>
              <button type="button" onClick={onOpenScanner}>
                <IconQr size={16} /> Scan QR
              </button>
              {onOpenAdBlocker && (
                <button type="button" onClick={onOpenAdBlocker}>
                  Ad-Blocker
                </button>
              )}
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
