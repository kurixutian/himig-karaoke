import { Suspense, lazy, useState, type MutableRefObject } from 'react';
import type { ReactionEvent, ReactionKind, YouTubeResult } from '@himig-karaoke/shared';
import type { KaraokeCommand } from '../../adapters/karaokeTransport';
import type { MaterialTheme } from '../../hooks/useTheme';
import type { StandaloneRole } from '../../hooks/useStandaloneRoom';
import { saveSingerName } from '../../lib/storage';
import { formatDuration } from '../../lib/format';
import { historyToPlayedRefs } from '../../lib/karaokeRanking';
import { ANIMAL_AVATARS, loadUserIdentity, saveUserIdentity } from '../../lib/userIdentity';
import type { UserProfileData, UserSongStat } from '../../lib/userProfile';
import { toQueueItem, canPeerControlCurrent, type StandaloneState } from '../../lib/webKaraoke';
import { IconDown, IconMic, IconMonitor, IconPause, IconPlay, IconQr, IconRestart, IconSkip, IconUp } from '../Icons';
import { QueueList } from '../QueueList';
import { ReactionStack } from '../ReactionStack';
import { ConfirmDialog } from '../shared/ConfirmDialog';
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
  displayHostStage?: boolean;
  rejoinRoomCode?: string;
  videoRef: MutableRefObject<HTMLVideoElement | null>;
  onTabChange: (tab: 'search' | 'queue' | 'history' | 'host') => void;
  onSingerNameChange: (name: string) => void;
  onJoinCodeInputChange: (val: string) => void;
  onJoinRoom: (code: string) => void;
  onRetryConnection: () => void;
  onSwitchToHost: () => void;
  onLeaveRoom: () => void;
  onTogglePartyMode: (enabled: boolean) => void;
  onToggleRoomLock?: (locked: boolean) => void;
  onKickGuest?: (uid: string) => void;
  onGovernanceChange: (values: { maxSongsPerGuest?: number | null; maxGuests?: number | null; allowMultipleReserves?: boolean; autoPlayNext?: boolean }) => void;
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
  onMoveTop?: (id: string) => Promise<void>;
  onClearQueue?: () => void;
  onShuffleQueue?: () => void;
  onSeek?: (positionSec: number) => void;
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
  onOpenAdBlocker?: () => void;
  onNotify: (msg: string) => void;
  onNavigate: (path: string) => void;
}

export function StandaloneRemoteView(p: StandaloneRemoteViewProps) {
  const [videoCollapsed, setVideoCollapsed] = useState(false);
  const [pendingSearchQuery, setPendingSearchQuery] = useState<string | null>(null);
  const [expandedNowPlaying, setExpandedNowPlaying] = useState(false);
  const [shareQrOpen, setShareQrOpen] = useState(false);
  const [shareToast, setShareToast] = useState('');
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [confirmClearQueue, setConfirmClearQueue] = useState(false);
  const [avatarId, setAvatarId] = useState(() => loadUserIdentity().avatarId);
  const showHostStage = p.role === 'host' && Boolean(p.state.current) && p.displayHostStage !== false;
  const showQuickStrip = p.tab === 'search' || p.tab === 'queue';
  const activeTracks = [p.state.current, ...p.state.queue].filter((x): x is NonNullable<typeof x> => Boolean(x));
  const playedTracks = historyToPlayedRefs(p.state.history);
  const canDeleteAll = p.role === 'host';
  const canControlCurrent = canPeerControlCurrent(p.state.current, p.currentClientId, p.state.partyMode);
  const currentRemainingSec = Math.max(0, (p.state.durationSec ?? 0) - (p.state.positionSec ?? 0));
  const myAvatarEmoji = ANIMAL_AVATARS.find((a) => a.id === avatarId)?.emoji ?? '🎤';
  const progressPct = p.state.durationSec ? Math.min(100, Math.max(0, ((p.state.positionSec ?? 0) / p.state.durationSec) * 100)) : 0;

  return (
    <div className={`remote-shell ${showHostStage ? 'has-stage' : 'widescreen'}`}>
      <div className="remote-ambient-wash" aria-hidden="true" />
      <header className="remote-header">
        <div className="remote-brand">
          <span className="brand-mark"><img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="Himig Karaoke" /></span>
          <div className="remote-brand-text">
            <strong>Himig Karaoke</strong>
            <span>
              <span className={`status-dot ${p.peerConnected ? 'online' : ''}`} />
              {p.role === 'none'
                ? 'Not in a room'
                : `${p.state.roomCode} · ${p.role === 'remote' ? (p.peerConnected ? 'Connected' : p.peerStatus) : p.state.connectedPeers === 0 ? 'Solo' : `${p.state.connectedPeers} in room`}`}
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
          {p.role === 'remote' && <button type="button" onClick={() => setShareQrOpen(true)}>Share QR</button>}
        </div>
      </header>

      <div className={showHostStage ? 'remote-grid' : 'remote-grid remote-grid-no-stage'}>
        {!showHostStage && (
          <aside className="remote-summary-col card" aria-label="Room and now playing summary">
            <div className="admin-row" style={{ paddingTop: 0 }}>
              <strong>{p.role === 'none' ? 'No Active Room' : `Room ${p.state.roomCode}`}</strong>
              <span className={`pill-badge ${p.peerConnected ? 'ok' : ''}`}>
                {p.role === 'host' ? (p.state.connectedPeers === 0 ? 'Solo' : `${p.state.connectedPeers} in room`) : p.peerConnected ? 'Live' : p.role === 'none' ? 'Idle' : 'Offline'}
              </span>
            </div>
            <div className="remote-summary-art">
              {p.state.current?.thumbnailUrl ? (
                <img src={p.state.current.thumbnailUrl} alt="" decoding="async" />
              ) : (
                <IconMic size={28} />
              )}
            </div>
            <div className="track-meta">
              <div className="track-title">{p.state.current?.title ?? 'Ready to sing'}</div>
              <div className="track-sub">
                {p.state.current
                  ? `${p.state.current.reservedByAvatar ? `${ANIMAL_AVATARS.find((a) => a.id === p.state.current?.reservedByAvatar)?.emoji ?? '🎤'} ` : ''}${p.state.current.reservedByName ?? p.state.current.singerName}`
                  : 'Pick a song from Search to begin.'}
              </div>
            </div>
            {p.state.current && (p.state.durationSec ?? 0) > 0 && (
              <>
                <div className="remote-summary-progress" aria-hidden="true">
                  <div style={{ transform: `scaleX(${(progressPct / 100).toFixed(4)})` }} />
                </div>
                <div className="track-sub tabular">
                  {formatDuration(p.state.positionSec ?? 0)} / {formatDuration(p.state.durationSec ?? 0)}
                </div>
              </>
            )}
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => p.onNavigate('/tv')} style={{ flex: 1 }}>
                <IconMonitor size={15} /> Stage
              </button>
              {p.role === 'remote' && (
                <button type="button" className="tonal" onClick={() => setShareQrOpen(true)} style={{ flex: 1 }}>
                  <IconQr size={15} /> Share QR
                </button>
              )}
            </div>
          </aside>
        )}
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
                  nextTrack={p.state.queue[0] ?? null}
                  queueCount={p.state.queue.length}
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
              <div className="singer-pill">
                <button
                  type="button"
                  className="singer-avatar-btn"
                  aria-label="Change animal avatar"
                  title="Change avatar"
                  onClick={() => setAvatarPickerOpen(true)}
                >
                  {myAvatarEmoji}
                </button>
                <input
                  id="st-singer"
                  type="text"
                  maxLength={32}
                  aria-label="Your singer name"
                  placeholder="Your name"
                  value={p.singerName}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    p.onSingerNameChange(nextName);
                    saveSingerName(nextName);
                    saveUserIdentity({ displayName: nextName, avatarId });
                  }}
                />
              </div>
              {p.state.current && (
                <div className="reaction-bar">
                  <button type="button" className={p.reactionCooldown ? 'reaction-cooldown' : ''} disabled={p.reactionCooldown} aria-label="Applause" onClick={() => p.onSendReaction('clap')}>👏</button>
                  <button type="button" className={p.reactionCooldown ? 'reaction-cooldown' : ''} disabled={p.reactionCooldown} aria-label="Love" onClick={() => p.onSendReaction('heart')}>❤️</button>
                  <button type="button" className={p.reactionCooldown ? 'reaction-cooldown' : ''} disabled={p.reactionCooldown} aria-label="Fire" onClick={() => p.onSendReaction('fire')}>🔥</button>
                  <button type="button" className={p.reactionCooldown ? 'reaction-cooldown' : ''} disabled={p.reactionCooldown} aria-label="Encore" onClick={() => p.onSendReaction('encore')}>🎤</button>
                  <button type="button" className={p.reactionCooldown ? 'reaction-cooldown' : ''} disabled={p.reactionCooldown} aria-label="Laugh" onClick={() => p.onSendReaction('laugh')}>😂</button>
                  <button type="button" className={p.reactionCooldown ? 'reaction-cooldown' : ''} disabled={p.reactionCooldown} aria-label="Celebrate" onClick={() => p.onSendReaction('celebrate')}>🎉</button>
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
            <>
              {p.role === 'none' && p.rejoinRoomCode && (
                <div className="card" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
                  <div>
                    <strong>Last room is still online</strong>
                    <div className="track-sub">Room {p.rejoinRoomCode}</div>
                  </div>
                  <button type="button" className="primary" onClick={() => p.onJoinRoom(p.rejoinRoomCode!)}>
                    Rejoin Room {p.rejoinRoomCode}
                  </button>
                </div>
              )}
              <StandaloneSearch
                canPickLocalFiles={p.role === 'host'}
                roomNowPlayingTitle={p.state.current?.title ?? null}
                pendingSearchQuery={pendingSearchQuery}
                onConsumePendingSearch={() => setPendingSearchQuery(null)}
                profile={p.profile}
                activeTracks={activeTracks}
                playedTracks={playedTracks}
                onProfileUpdated={p.onProfileUpdated}
                onToggleFavorite={p.onToggleFavorite}
                onAddYouTube={p.onAddYouTube}
                onAddLocalFiles={p.onAddLocalFiles}
              />
            </>
          )}

          {p.tab === 'queue' && (
            <>
              {!p.state.current && (
                <section className="queue-spotlight queue-spotlight-idle" aria-label="Now playing">
                  <div className="queue-spotlight-title">Ready to sing</div>
                  <div className="track-sub">Pick a track from Home to start the stage.</div>
                  <button type="button" className="primary" onClick={() => p.onTabChange('search')}>
                    Browse Songs
                  </button>
                </section>
              )}
              {p.state.current && (
                <section className="queue-spotlight" aria-label="Now playing">
                  <span className="micro-label" style={{ color: 'var(--primary)' }}>Now Playing</span>
                  <div className="queue-spotlight-art">
                    {p.state.current.thumbnailUrl ? (
                      <img src={p.state.current.thumbnailUrl} alt="" decoding="async" />
                    ) : (
                      <IconMic size={28} />
                    )}
                  </div>
                  <div className="queue-spotlight-title">{p.state.current.title}</div>
                  <div className="track-sub">
                    {ANIMAL_AVATARS.find((a) => a.id === p.state.current?.reservedByAvatar)?.emoji ?? '🎤'}{' '}
                    {p.state.current.reservedByName ?? p.state.current.singerName}
                  </div>
                  {(p.state.durationSec ?? 0) > 0 && (
                    <>
                      <div className="queue-spotlight-progress" aria-hidden="true">
                        <div style={{ transform: `scaleX(${(progressPct / 100).toFixed(4)})` }} />
                      </div>
                      <div className="queue-spotlight-times tabular">
                        <span>{formatDuration(p.state.positionSec ?? 0)}</span>
                        <span>{formatDuration(p.state.durationSec ?? 0)}</span>
                      </div>
                    </>
                  )}
                  <div className="queue-spotlight-controls">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Restart song"
                      onClick={() => p.onCommand('restart')}
                    >
                      <IconRestart size={18} />
                    </button>
                    <button
                      type="button"
                      className="primary queue-spotlight-play"
                      aria-label={p.state.isPlaying ? 'Pause' : 'Play'}
                      onClick={() => p.onCommand('toggle')}
                    >
                      {p.state.isPlaying ? <IconPause size={20} /> : <IconPlay size={20} />}
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label="Next song"
                      onClick={() => p.onCommand('skip')}
                    >
                      <IconSkip size={18} />
                    </button>
                  </div>
                  <div className="track-sub">
                    {p.state.queue[0] ? `Next: ${p.state.queue[0].title}` : 'Queue is clear'}
                  </div>
                </section>
              )}
              <div className="queue-tab-inline-list">
                <div className="feed-section-head">
                  <h3>Up Next <span className="tabular" style={{ color: 'var(--muted)', fontWeight: 500 }}>({p.state.queue.length})</span></h3>
                  {p.state.queue.length > 0 && (p.canManageAll || canDeleteAll) && (
                    <div className="queue-header-actions">
                      {p.canManageAll && p.state.queue.length > 1 && p.onShuffleQueue && (
                        <button type="button" onClick={p.onShuffleQueue}>Shuffle</button>
                      )}
                      {canDeleteAll && p.onClearQueue && (
                        <button type="button" onClick={() => setConfirmClearQueue(true)}>Clear</button>
                      )}
                    </div>
                  )}
                </div>
                <QueueList items={p.state.queue.map(toQueueItem)} currentClientId={p.currentClientId} canManageAll={p.canManageAll} canDeleteAll={canDeleteAll} canMoveOwn currentRemainingSec={currentRemainingSec} onRemove={p.onRemove} onMove={p.onMove} onMoveTop={p.onMoveTop} />
              </div>
            </>
          )}

          {p.tab === 'history' && (
            <Suspense fallback={null}>
              <UserInsightsPanel
                profile={p.profile}
                activeTracks={activeTracks}
                playedTracks={playedTracks}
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
              roomCode={p.state.roomCode} qrUrl={p.qrUrl} role={p.role} peerStatus={p.peerStatus} peerConnected={p.peerConnected}
              connectedPeers={p.state.connectedPeers} queueLength={p.state.queue.length} hasCurrent={Boolean(p.state.current)}
              partyMode={p.state.partyMode} roomLocked={p.state.roomLocked} guests={p.state.guests}
              maxSongsPerGuest={p.state.maxSongsPerGuest ?? null} maxGuests={p.state.maxGuests ?? null} allowMultipleReserves={p.state.allowMultipleReserves ?? false} autoPlayNext={p.state.autoPlayNext !== false} qrDataUrl={p.qrDataUrl} joinCodeInput={p.joinCodeInput} rejoinRoomCode={p.rejoinRoomCode} theme={p.theme} amoled={p.amoled}
              onJoinCodeInputChange={p.onJoinCodeInputChange} onJoinRoom={p.onJoinRoom} onRetryConnection={p.onRetryConnection} onTogglePartyMode={p.onTogglePartyMode} onToggleRoomLock={p.onToggleRoomLock} onKickGuest={p.onKickGuest} onGovernanceChange={p.onGovernanceChange}
              onSwitchToHost={p.onSwitchToHost} onLeaveRoom={p.onLeaveRoom} onOpenScanner={p.onOpenScanner}
              onOpenOnboarding={p.onOpenOnboarding} onOpenSupport={p.onOpenSupport} onOpenAdBlocker={p.onOpenAdBlocker} onThemeChange={p.onThemeChange}
              onAmoledChange={p.onAmoledChange} onNotify={p.onNotify}
            />
          )}
        </div>
        <aside className="remote-persistent-queue card" aria-label="Persistent queue">
          <div className="persistent-queue-head">
            <h2>Up Next</h2>
            <span className="pill-badge tabular">{p.state.queue.length}</span>
          </div>
          {p.state.queue.length > 0 && (p.canManageAll || canDeleteAll) && (
            <div className="queue-header-actions" style={{ justifyContent: 'flex-end' }}>
              {p.canManageAll && p.state.queue.length > 1 && p.onShuffleQueue && (
                <button type="button" onClick={p.onShuffleQueue}>Shuffle</button>
              )}
              {canDeleteAll && p.onClearQueue && (
                <button type="button" onClick={() => setConfirmClearQueue(true)}>Clear</button>
              )}
            </div>
          )}
          <QueueList embedded items={p.state.queue.map(toQueueItem)} currentClientId={p.currentClientId} canManageAll={p.canManageAll} canDeleteAll={canDeleteAll} canMoveOwn currentRemainingSec={currentRemainingSec} onRemove={p.onRemove} onMove={p.onMove} onMoveTop={p.onMoveTop} />
        </aside>
      </div>

      <RemotePlaybackBar
        current={p.state.current} roomCode={p.state.roomCode} activeTab={p.tab} isPlaying={p.state.isPlaying}
        positionSec={p.state.positionSec ?? 0} durationSec={p.state.durationSec ?? 0}
        tuneOpen={p.showTune} onOpenTune={() => p.onSetTuneOpen(true)} onBrowse={() => p.onTabChange('search')}
        onCommand={p.onCommand}
        onExpand={() => setExpandedNowPlaying(true)}
      />

      {expandedNowPlaying && <div className="phase4-overlay" role="dialog" aria-modal="true" aria-label="Now playing" onClick={() => setExpandedNowPlaying(false)}><section className="phase4-sheet now-playing-sheet" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="phase4-close" onClick={() => setExpandedNowPlaying(false)} aria-label="Close">×</button>
        {p.state.current?.thumbnailUrl && <div className="now-playing-ambient" style={{ backgroundImage: `url("${p.state.current.thumbnailUrl}")` }} />}
        <div className="now-playing-art">{p.state.current?.thumbnailUrl && <img src={p.state.current.thumbnailUrl} alt="" />}</div>
        <h2>{p.state.current?.title ?? 'Ready to sing'}</h2>
        <p>{p.state.current?.reservedByAvatar ? `${ANIMAL_AVATARS.find((a) => a.id === p.state.current?.reservedByAvatar)?.emoji ?? '🎤'} ` : ''}{p.state.current?.reservedByName ?? p.state.current?.singerName ?? 'No song playing'}</p>
        <div className="now-playing-controls">
          {(p.state.durationSec ?? 0) > 0 && canControlCurrent && p.onSeek ? (
            <input
              type="range"
              className="now-playing-scrubber"
              aria-label="Seek song position"
              min={0}
              max={p.state.durationSec ?? 1}
              step={1}
              value={Math.min(p.state.positionSec ?? 0, p.state.durationSec ?? 1)}
              onChange={(e) => p.onSeek?.(Number(e.target.value))}
            />
          ) : (
            <div className="now-playing-progress"><div style={{ transform: `scaleX(${(p.state.durationSec ? Math.min(1, Math.max(0, (p.state.positionSec ?? 0) / p.state.durationSec)) : 0).toFixed(4)})` }} /></div>
          )}
          {(p.state.durationSec ?? 0) > 0 && (
            <div className="now-playing-times tabular">
              <span>{formatDuration(p.state.positionSec ?? 0)}</span>
              <span>{formatDuration(p.state.durationSec ?? 0)}</span>
            </div>
          )}
        </div>
        {p.state.current && (
          <>
            {canControlCurrent && (
              <div className="now-playing-transport">
                <button type="button" className="icon-btn" aria-label="Restart song" onClick={() => p.onCommand('restart')}>
                  <IconRestart size={18} />
                </button>
                <button type="button" className="primary icon-btn" aria-label={p.state.isPlaying ? 'Pause' : 'Play'} onClick={() => p.onCommand('toggle')}>
                  {p.state.isPlaying ? <IconPause size={22} /> : <IconPlay size={22} />}
                </button>
                <button type="button" className="icon-btn" aria-label="Next song" onClick={() => p.onCommand('skip')}>
                  <IconSkip size={18} />
                </button>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
              <button type="button" className="btn-secondary" onClick={() => { setExpandedNowPlaying(false); p.onSetTuneOpen(true); }}>Tempo &amp; Key</button>
            </div>
          </>
        )}
        <strong>{p.state.queue[0] ? `Up next: ${p.state.queue[0].title}` : 'Queue is clear'}</strong>
        <div className="now-playing-reactions">{(['fire','clap','heart','laugh','encore','celebrate'] as const).map((kind) => <button key={kind} type="button" onClick={() => p.onSendReaction(kind)}>{({ clap:'👏', heart:'❤️', fire:'🔥', encore:'🎤', laugh:'😂', celebrate:'🎉' })[kind]}</button>)}</div>
        <span className="sr-only">Guest playback is muted; audio plays on the host stage.</span>
      </section></div>}

      {shareQrOpen && <div className="phase4-overlay" role="dialog" aria-modal="true" aria-label="Share room QR" onClick={() => setShareQrOpen(false)}><section className="phase4-sheet share-qr-sheet" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="phase4-close" onClick={() => setShareQrOpen(false)} aria-label="Close">×</button><h2>Share room {p.state.roomCode}</h2>
        {p.qrDataUrl && <img src={p.qrDataUrl} alt={`QR code for room ${p.state.roomCode}`} />}
        <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(p.qrUrl); setShareToast('Invite link copied'); } catch { setShareToast(p.qrUrl); } }}>Copy Invite Link</button>
        <button type="button" onClick={async () => { if (navigator.share) { try { await navigator.share({ title: 'Join my Himig Karaoke room', url: p.qrUrl, text: `Room ${p.state.roomCode}` }); } catch { /* dismissed */ } } else { try { await navigator.clipboard.writeText(p.qrUrl); setShareToast('Invite link copied'); } catch { setShareToast(p.qrUrl); } } }}>Share invite</button>
        {shareToast && <p role="status">{shareToast}</p>}
      </section></div>}

      {avatarPickerOpen && <div className="phase4-overlay" role="dialog" aria-modal="true" aria-label="Choose avatar" onClick={() => setAvatarPickerOpen(false)}><section className="phase4-sheet" style={{ maxWidth: 380, textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
        <button type="button" className="phase4-close" onClick={() => setAvatarPickerOpen(false)} aria-label="Close">×</button>
        <h2>Choose your avatar</h2>
        <div aria-label="Animal avatars" className="avatar-choice-grid" style={{ marginTop: '0.75rem' }}>
          {ANIMAL_AVATARS.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`avatar-choice-btn${avatarId === a.id ? ' active' : ''}`}
              aria-label={a.label}
              aria-pressed={avatarId === a.id}
              onClick={() => {
                setAvatarId(a.id);
                saveUserIdentity({ displayName: p.singerName, avatarId: a.id });
                setAvatarPickerOpen(false);
              }}
            >
              {a.emoji}
            </button>
          ))}
        </div>
      </section></div>}

      <TuneSheet
        open={p.showTune} current={p.state.current} tempo={p.state.tempo}
        availableRates={p.availableRates} localPitch={p.localPitch}
        onTempo={p.onTempo} onLocalPitchChange={p.onLocalPitchChange} onClose={() => p.onSetTuneOpen(false)}
      />

      <ConfirmDialog
        open={confirmClearQueue}
        title="Clear the entire queue?"
        message="This will remove all upcoming songs from the room queue. The currently playing track will keep playing."
        confirmLabel="Clear Queue"
        onCancel={() => setConfirmClearQueue(false)}
        onConfirm={() => {
          setConfirmClearQueue(false);
          p.onClearQueue?.();
        }}
      />

      <ReactionStack reactions={p.reactions} />
    </div>
  );
}
