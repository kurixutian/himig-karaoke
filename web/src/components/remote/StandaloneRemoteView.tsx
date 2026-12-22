import { Suspense, lazy, useState, type MutableRefObject } from 'react';
import type { ReactionEvent, ReactionKind, YouTubeResult } from '@himig-karaoke/shared';
import type { KaraokeCommand } from '../../adapters/karaokeTransport';
import type { MaterialTheme } from '../../hooks/useTheme';
import type { StandaloneRole } from '../../hooks/useStandaloneRoom';
import { saveSingerName } from '../../lib/storage';
import type { UserProfileData, UserSongStat } from '../../lib/userProfile';
import { toQueueItem, type StandaloneState } from '../../lib/webKaraoke';
import { IconClap, IconDown, IconFlame, IconHeart, IconMic, IconMonitor, IconQr, IconStar, IconUp } from '../Icons';
import { QueueList } from '../QueueList';
import { ReactionStack } from '../ReactionStack';
import { StandaloneSearch } from '../StandaloneSearch';
import { StandaloneStage, type PlaybackProgressInfo } from '../tv/StandaloneStage';
import { RemotePlaybackBar } from './RemotePlaybackBar';
import { RoomHostPanel } from './RoomHostPanel';
import { TuneSheet } from './TuneSheet';

const UserInsightsPanel = lazy(() =>
  import('../UserInsightsPanel').then((m) => ({ default: m.UserInsightsPanel })),
);

interface StandaloneRemoteViewProps {
  role: StandaloneRole;
  state: StandaloneState;
  currentClientId: string;
  canManageAll: boolean;
  tab: 'search' | 'queue' | 'history' | 'host';
  singerName: string;
  peerConnected: boolean;
  peerStatus: string;
  peerDiagnostic?: string;
  reactionCooldown: boolean;
  reactions: ReactionEvent[];
  qrDataUrl: string;
  qrUrl: string;
  joinCodeInput: string;
  showTune: boolean;
  localPitch: number;
  availableRates: number[];
  theme: MaterialTheme;
  amoled: boolean;
  profile: UserProfileData;
  videoRef: MutableRefObject<HTMLVideoElement | null>;
  onTabChange: (tab: 'search' | 'queue' | 'history' | 'host') => void;
  onSingerNameChange: (name: string) => void;
  onJoinCodeInputChange: (val: string) => void;
  onJoinRoom: (code: string) => void;
  onRetryConnection: () => void;
  onSwitchToHost: () => void;
  onLeaveRoom: () => void;
  onTogglePartyMode: (enabled: boolean) => void;
  onThemeChange: (theme: MaterialTheme) => void;
  onAmoledChange: (enabled: boolean) => void;
  onProfileUpdated: (next: UserProfileData) => void;
  onToggleFavorite: (track: YouTubeResult) => void;
  onTogglePin?: (track: { videoId: string; title: string; channel: string; thumbnailUrl?: string; durationSec?: number | null; source?: 'youtube' | 'local' }) => void;
  onReserveCached?: (stat: UserSongStat) => void;
  onPreview: (track: YouTubeResult) => void;
  onClearProfile: () => void;
  onAddYouTube: (videoId: string, title: string, channel: string, playNext: boolean, thumbnailUrl?: string, durationSec?: number | null) => boolean;
  onAddLocalFiles: (files: FileList) => void;
  onRemove: (id: string) => Promise<void>;
  onMove: (id: string, dir: -1 | 1) => Promise<void>;
  onCommand: (cmd: KaraokeCommand) => void;
  onEnded: () => void;
  onTempo: (tempo: number) => void;
  onLocalPitchChange: (pitch: number) => void;
  onSetTuneOpen: (open: boolean) => void;
  onSendReaction: (kind: ReactionKind) => void;
  onPlayingChange: (playing: boolean) => void;
  onPlaybackProgress: (info: PlaybackProgressInfo) => void;
  onAvailableRates: (rates: number[]) => void;
  onOpenScanner: () => void;
  onOpenOnboarding: () => void;
  onOpenSupport: () => void;
  onNotify: (msg: string) => void;
  onNavigate: (path: string) => void;
}

export function StandaloneRemoteView(p: StandaloneRemoteViewProps) {
  const [videoCollapsed, setVideoCollapsed] = useState(false);
  const [pendingSearchQuery, setPendingSearchQuery] = useState<string | null>(null);
  const showHostStage = p.role === 'host' && Boolean(p.state.current);
  const showQuickStrip = p.tab === 'search' || p.tab === 'queue';

  return (
    <div className={`remote-shell ${showHostStage ? 'has-stage' : ''}`}>
      <header className="remote-header">
        <div className="remote-brand">
          <span className="brand-mark"><img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="Himig Karaoke" /></span>
          <div className="remote-brand-text">
            <strong>Himig Karaoke</strong>
            <span>
              <span className={`status-dot ${p.peerConnected ? 'online' : ''}`} />
              {p.role === 'none'
                ? 'Not in a room'
                : `${p.state.roomCode} · ${p.role === 'remote' ? (p.peerConnected ? 'Connected' : p.peerStatus) : `${p.state.connectedPeers} linked`}`}
            </span>
          </div>
        </div>
        <div className="remote-header-actions">
          {p.role === 'remote' && !p.peerConnected && (
            <button type="button" className="tonal" onClick={p.onRetryConnection} aria-label="Retry connection" title="Retry connection">
              Retry
            </button>
          )}
          <button type="button" onClick={p.onOpenScanner} aria-label="Scan QR code" title="Scan QR">
            <IconQr size={17} /> <span className="action-label">Scan</span>
          </button>
          <button type="button" onClick={() => p.onNavigate('/tv')} aria-label="Stage view" title="Stage">
            <IconMonitor size={17} /> <span className="action-label">Stage</span>
          </button>
        </div>
      </header>

      <div className={showHostStage ? 'remote-grid' : 'remote-single'}>
        {showHostStage && p.state.current && (
          <div className="remote-stage-col">
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div className="stage-collapse-bar">
                <span className="track-sub" style={{ flex: 1 }}>
                  Now Playing · {p.state.current.singerName}
                </span>
                <button
                  type="button"
                  className="ghost stage-toggle-btn"
                  aria-expanded={!videoCollapsed}
                  onClick={() => setVideoCollapsed((v) => !v)}
                >
                  {videoCollapsed ? <IconDown size={15} /> : <IconUp size={15} />}
                  {videoCollapsed ? 'Show Video' : 'Hide Video'}
                </button>
              </div>
              <div className={`stage-embed-wrap ${videoCollapsed ? 'collapsed' : ''}`}>
                <StandaloneStage
                  current={p.state.current}
                  hasNext={p.state.queue.length > 0}
                  isPlaying={p.state.isPlaying}
                  tempo={p.state.tempo}
                  localPitch={p.localPitch}
                  seekSeq={p.state.seekSeq}
                  seekTargetSec={p.state.seekTargetSec}
                  initialPositionSec={p.state.positionSec ?? 0}
                  videoRef={p.videoRef}
                  onEnded={p.onEnded}
                  onSkip={() => p.onCommand('skip')}
                  onTogglePlay={() => p.onCommand('toggle')}
                  onPlayingChange={p.onPlayingChange}
                  onPlaybackProgress={p.onPlaybackProgress}
                  onAvailableRates={p.onAvailableRates}
                />
              </div>
            </div>
          </div>
        )}

        <div className="remote-main-col">
          {showQuickStrip && (
            <div className="quick-strip">
              <label className="singer-pill" htmlFor="st-singer">
                <IconMic size={15} />
                <input
                  id="st-singer"
                  type="text"
                  maxLength={32}
                  placeholder="Your name"
                  value={p.singerName}
                  onChange={(e) => {
                    p.onSingerNameChange(e.target.value);
                    saveSingerName(e.target.value);
                  }}
                />
              </label>
              {p.state.current && (
                <div className="reaction-bar">
                  <button type="button" className={p.reactionCooldown ? 'reaction-cooldown' : ''} disabled={p.reactionCooldown} aria-label="Applause" onClick={() => p.onSendReaction('clap')}><IconClap size={16} /></button>
                  <button type="button" className={p.reactionCooldown ? 'reaction-cooldown' : ''} disabled={p.reactionCooldown} aria-label="Love" onClick={() => p.onSendReaction('heart')}><IconHeart size={16} /></button>
                  <button type="button" className={p.reactionCooldown ? 'reaction-cooldown' : ''} disabled={p.reactionCooldown} aria-label="Fire" onClick={() => p.onSendReaction('fire')}><IconFlame size={16} /></button>
                  <button type="button" className={p.reactionCooldown ? 'reaction-cooldown' : ''} disabled={p.reactionCooldown} aria-label="Encore" onClick={() => p.onSendReaction('encore')}><IconStar size={16} /></button>
                </div>
              )}
            </div>
          )}

          <nav className="tab-bar">
            <button type="button" className={p.tab === 'search' ? 'active' : ''} onClick={() => p.onTabChange('search')}>Home</button>
            <button type="button" className={p.tab === 'queue' ? 'active' : ''} onClick={() => p.onTabChange('queue')}>Queue ({p.state.queue.length})</button>
            <button type="button" className={p.tab === 'history' ? 'active' : ''} onClick={() => p.onTabChange('history')}>Insights</button>
            <button type="button" className={p.tab === 'host' ? 'active' : ''} onClick={() => p.onTabChange('host')}>Host</button>
          </nav>

          {p.tab === 'search' && (
            <StandaloneSearch
              canPickLocalFiles={p.role === 'host'}
              roomNowPlayingTitle={p.state.current?.title ?? null}
              pendingSearchQuery={pendingSearchQuery}
              onConsumePendingSearch={() => setPendingSearchQuery(null)}
              profile={p.profile}
              onProfileUpdated={p.onProfileUpdated}
              onToggleFavorite={p.onToggleFavorite}
              onAddYouTube={p.onAddYouTube}
              onAddLocalFiles={p.onAddLocalFiles}
            />
          )}

          {p.tab === 'queue' && (
            <QueueList items={p.state.queue.map(toQueueItem)} currentClientId={p.currentClientId} canManageAll={p.canManageAll} canMoveOwn onRemove={p.onRemove} onMove={p.onMove} />
          )}

          {p.tab === 'history' && (
            <Suspense fallback={null}>
              <UserInsightsPanel
                profile={p.profile}
                onPreview={p.onPreview}
                onReserve={(r) => p.onAddYouTube(r.videoId, r.title, r.channel, false, r.thumbnailUrl, r.durationSec)}
                onReserveCached={p.onReserveCached}
                onToggleFavorite={p.onToggleFavorite}
                onTogglePin={p.onTogglePin}
                onProfileUpdated={p.onProfileUpdated}
                onQuickSearch={(term) => {
                  setPendingSearchQuery(term);
                  p.onTabChange('search');
                }}
                onClear={p.onClearProfile}
              />
            </Suspense>
          )}

          {p.tab === 'host' && (
            <RoomHostPanel
              roomCode={p.state.roomCode} qrUrl={p.qrUrl} role={p.role} peerStatus={p.peerStatus} peerDiagnostic={p.peerDiagnostic}
              connectedPeers={p.state.connectedPeers} queueLength={p.state.queue.length} hasCurrent={Boolean(p.state.current)}
              partyMode={p.state.partyMode} qrDataUrl={p.qrDataUrl} joinCodeInput={p.joinCodeInput} theme={p.theme} amoled={p.amoled}
              onJoinCodeInputChange={p.onJoinCodeInputChange} onJoinRoom={p.onJoinRoom} onRetryConnection={p.onRetryConnection} onTogglePartyMode={p.onTogglePartyMode}
              onSwitchToHost={p.onSwitchToHost} onLeaveRoom={p.onLeaveRoom} onOpenScanner={p.onOpenScanner}
              onOpenOnboarding={p.onOpenOnboarding} onOpenSupport={p.onOpenSupport} onThemeChange={p.onThemeChange}
              onAmoledChange={p.onAmoledChange} onNotify={p.onNotify}
            />
          )}
        </div>
      </div>

      <RemotePlaybackBar
        current={p.state.current} roomCode={p.state.roomCode} isPlaying={p.state.isPlaying}
        positionSec={p.state.positionSec ?? 0} durationSec={p.state.durationSec ?? 0}
        tuneOpen={p.showTune} onOpenTune={() => p.onSetTuneOpen(true)} onBrowse={() => p.onTabChange('search')}
        onCommand={p.onCommand}
      />

      <TuneSheet
        open={p.showTune} current={p.state.current} tempo={p.state.tempo}
        availableRates={p.availableRates} localPitch={p.localPitch}
        onTempo={p.onTempo} onLocalPitchChange={p.onLocalPitchChange} onClose={() => p.onSetTuneOpen(false)}
      />

      <ReactionStack reactions={p.reactions} />
    </div>
  );
}
