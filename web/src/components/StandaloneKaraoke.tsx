import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { YouTubeResult } from '@himig-karaoke/shared';
import { useStandaloneRoom } from '../hooks/useStandaloneRoom';
import { useAmoled, useTheme } from '../hooks/useTheme';
import { putOfflineBlob } from '../lib/offlineMediaCache';
import { ValidPlayTracker } from '../lib/playTracker';
import { incrementSupportSongCount, loadLastRoomCode, loadSingerName, loadSupportPrefs, saveSingerName, saveSupportMuted } from '../lib/storage';
import {
  clearUserProfile, isUserFavorite, loadUserProfile, recordUserSongReserve,
  recordUserValidPlay, setUserLocalCacheKey, toggleUserFavorite, toggleUserPinnedCache,
  type UserProfileData, type UserSongStat,
} from '../lib/userProfile';
import { toQueueItem, type StandaloneTrack } from '../lib/webKaraoke';
import { OnboardingSheet, hasCompletedOnboarding, type RoomChoice } from './OnboardingSheet';
import { GuestTurnModal } from './GuestTurnModal';
import { SongPreviewSheet } from './SongPreviewSheet';
import { StandaloneRemoteView } from './remote/StandaloneRemoteView';
import { StandaloneTvView } from './tv/StandaloneTvView';
import { StandaloneSearch } from './StandaloneSearch';
import { QueueList } from './QueueList';
import type { PlaybackProgressInfo } from './tv/StandaloneStage';
import { hostTvPresentation, shouldShowSoloHostStage } from '../lib/hostTvPresentation';
import { historyToPlayedRefs } from '../lib/karaokeRanking';
import { getRejoinableRoomCode, isRoomActive } from '../lib/p2pPeers';

const AdBlockerGuideModal = lazy(() => import('./AdBlockerGuideModal').then((m) => ({ default: m.AdBlockerGuideModal })));

const QrScannerSheet = lazy(() => import('./QrScannerSheet').then((m) => ({ default: m.QrScannerSheet })));
const SongSidebar = lazy(() => import('./SongSidebar').then((m) => ({ default: m.SongSidebar })));
const SupportAboutSheet = lazy(() => import('./SupportAboutSheet').then((m) => ({ default: m.SupportAboutSheet })));

const SUPPORT_SESSION_KEY = 'himig_karaoke_support_shown_session';

interface StandaloneKaraokeProps {
  route: '/remote' | '/tv' | '/player';
  basePrefix: string;
  onNavigate: (path: string) => void;
}

export function StandaloneKaraoke({ route, basePrefix, onNavigate }: StandaloneKaraokeProps) {
  const [singerName, setSingerName] = useState(() => loadSingerName() || 'Guest');
  const [theme, setTheme] = useTheme();
  const [amoled, setAmoled] = useAmoled();
  const [profile, setProfile] = useState<UserProfileData>(() => loadUserProfile());
  const [tab, setTab] = useState<'search' | 'queue' | 'history' | 'host'>('search');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [showSupport, setShowSupport] = useState(false);
  const [showAdBlocker, setShowAdBlocker] = useState(false);
  const [supportAutoPrompt, setSupportAutoPrompt] = useState(false);
  const [showTune, setShowTune] = useState(false);
  const [localPitch, setLocalPitch] = useState(0);
  const [insightPreview, setInsightPreview] = useState<YouTubeResult | null>(null);
  const [rejoinRoomCode, setRejoinRoomCode] = useState('');
  const trackerRef = useRef(new ValidPlayTracker());

  const onSongAdded = useCallback((r: { videoId: string; title: string; channel: string; thumbnailUrl?: string; durationSec?: number | null }) => {
    setProfile(recordUserSongReserve({ videoId: r.videoId, title: r.title, channel: r.channel, thumbnailUrl: r.thumbnailUrl ?? `https://i.ytimg.com/vi/${r.videoId}/hqdefault.jpg`, durationSec: r.durationSec, source: 'youtube' }));
  }, []);
  const onNeedRoom = useCallback(() => setShowOnboarding(true), []);
  const onTrackSkipped = useCallback((itemId: string) => trackerRef.current.markFailedOrSkipped(itemId), []);
  const onResetTracker = useCallback(() => trackerRef.current.reset(), []);
  const room = useStandaloneRoom({ basePrefix, singerName, onSongAdded, onNeedRoom, onTrackSkipped, onResetTracker });
  const hostPresentation = hostTvPresentation(room.role, route);

  useEffect(() => {
    if (!room.queryCode) setShowOnboarding(true);
    if (room.queryCode) setJoinCodeInput(room.queryCode);
  }, [room.queryCode]);

  useEffect(() => {
    if (room.role !== 'none') { setRejoinRoomCode(''); return; }
    let live = true;
    try {
      const stored = loadLastRoomCode();
      void getRejoinableRoomCode(stored, isRoomActive).then((code) => { if (live) setRejoinRoomCode(code); });
    } catch { /* storage unavailable */ }
    return () => { live = false; };
  }, [room.role]);

  const activeTracks = [room.state.current, ...room.state.queue].filter((x): x is StandaloneTrack => Boolean(x));
  const playedTracks = historyToPlayedRefs(room.state.history);

  const promoteLocalToOffline = useCallback((track: StandaloneTrack) => {
    if (track.source !== 'local') return;
    const blob = room.getLocalBlobFile(track.id);
    if (!blob) return;
    void putOfflineBlob({ key: track.id, title: track.title, blob }).then((ok) => {
      if (ok) {
        setProfile(setUserLocalCacheKey(track.id, track.id));
        room.flashToast(`Saved offline — ${track.title}`);
      }
    });
  }, [room]);

  const commitValidPlay = useCallback((track: StandaloneTrack | null, durationSec?: number | null) => {
    if (!track) return;
    const id = track.videoId ?? track.localCacheKey ?? track.id;
    const { profile: next, newlyCached } = recordUserValidPlay({
      videoId: id, title: track.title, channel: track.subtitle,
      thumbnailUrl: track.thumbnailUrl, durationSec: durationSec ?? track.durationSec, source: track.source,
    });
    setProfile(next);
    if (newlyCached && track.source === 'local') promoteLocalToOffline(track);
    else if (newlyCached) room.flashToast(`Auto-cached "${track.title}" (3× plays)`);

    try {
      const prefs = loadSupportPrefs();
      if (prefs.muted) return;
      if (sessionStorage.getItem(SUPPORT_SESSION_KEY) === '1') return;
      const count = incrementSupportSongCount();
      if (count % 10 === 0) {
        sessionStorage.setItem(SUPPORT_SESSION_KEY, '1');
        setSupportAutoPrompt(true);
        setShowSupport(true);
      }
    } catch { /* ignore storage errors */ }
  }, [promoteLocalToOffline, room]);

  const handleProgress = useCallback((info: PlaybackProgressInfo) => {
    room.reportProgress(info.currentSec, info.durationSec, info.isPlaying);
    const cur = room.state.current;
    if (!cur || !info.isPlaying) return;
    if (trackerRef.current.recordProgress(cur.id, info.currentSec, info.durationSec)) {
      commitValidPlay(cur, info.durationSec);
    }
  }, [room, commitValidPlay]);

  const handleEnded = useCallback(() => {
    const cur = room.state.current;
    if (cur && trackerRef.current.recordNaturalEnd(cur.id)) commitValidPlay(cur, room.state.durationSec);
    room.advanceEnded();
  }, [room, commitValidPlay]);

  const handleCommand = useCallback((cmd: Parameters<typeof room.command>[0]) => {
    if (cmd === 'skip' && room.state.current) trackerRef.current.markFailedOrSkipped(room.state.current.id);
    room.command(cmd);
  }, [room]);

  const handleToggleFavorite = useCallback((track: YouTubeResult) => setProfile(toggleUserFavorite(track)), []);
  const handleTogglePin = useCallback((track: { videoId: string; title: string; channel: string; thumbnailUrl?: string; durationSec?: number | null; source?: 'youtube' | 'local' }) => {
    const next = toggleUserPinnedCache(track);
    setProfile(next);
    if (track.source === 'local' && next.songs[track.videoId]?.pinnedCache) {
      const blob = room.getLocalBlobFile(track.videoId);
      if (blob) void putOfflineBlob({ key: track.videoId, title: track.title, blob }).then((ok) => ok && setProfile(setUserLocalCacheKey(track.videoId, track.videoId)));
    }
  }, [room]);

  const handleAddYouTube = (videoId: string, title: string, channel: string, playNext: boolean, thumbnailUrl?: string, durationSec?: number | null): boolean =>
    room.addYouTube({ videoId, title, channel, playNext, thumbnailUrl, durationSec });
  const handleReserveStat = (stat: UserSongStat) => {
    if (stat.source === 'local' && stat.localCacheKey) void room.addCachedLocalTrack({ id: stat.videoId, title: stat.title, localCacheKey: stat.localCacheKey });
    else handleAddYouTube(stat.videoId, stat.title, stat.channel, false, stat.thumbnailUrl, stat.durationSec);
  };
  const handleJoin = (code: string) => { setJoinCodeInput(code.trim().toUpperCase()); room.joinRoomByCode(code); setTab('search'); };
  const handleOnboardingFinish = (name: string, choice: RoomChoice, roomCode?: string) => {
    setSingerName(name); saveSingerName(name); setShowOnboarding(false);
    if (choice === 'host') { room.hostNewRoom(); onNavigate('/tv'); }
    else if (choice === 'scan') setShowScanner(true);
    else if (roomCode) handleJoin(roomCode);
    else setTab('host');
  };

  const flashToastRef = useRef(room.flashToast);
  flashToastRef.current = room.flashToast;
  useEffect(() => {
    const onOffline = () => flashToastRef.current('You are offline. Reconnecting…');
    const onOnline = () => flashToastRef.current('Back online.');
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  const closeOverlays = useCallback(() => {
    setShowSidebar(false);
    setShowScanner(false);
    setShowSupport(false);
    setShowAdBlocker(false);
    setInsightPreview(null);
  }, []);

  return (
    <>
      {hostPresentation.showStage ? (
        <StandaloneTvView
          state={room.state} qrUrl={room.qrUrl} qrDataUrl={room.qrDataUrl} peerStatus={room.peerStatus}
          localPitch={localPitch} reactions={room.reactions} videoRef={room.videoRef}
          onEnded={handleEnded} onPlayingChange={room.setHostPlaying} onPlaybackProgress={handleProgress}
          onAvailableRates={room.setAvailableRates} onCommand={handleCommand}
          onCloseOverlays={closeOverlays} onOpenScanner={() => setShowScanner(true)} onOpenAdBlocker={() => setShowAdBlocker(true)} onNavigate={onNavigate}
          maxSongsPerGuest={room.state.maxSongsPerGuest ?? null} maxGuests={room.state.maxGuests ?? null} allowMultipleReserves={room.state.allowMultipleReserves ?? false} autoPlayNext={room.state.autoPlayNext !== false} onGovernanceChange={room.setGovernance}
          sidebarSearch={<StandaloneSearch canPickLocalFiles profile={profile} activeTracks={activeTracks} playedTracks={playedTracks} onProfileUpdated={setProfile} onToggleFavorite={handleToggleFavorite} onAddYouTube={handleAddYouTube} onAddLocalFiles={room.addLocalFiles} />}
          sidebarQueue={<QueueList items={room.state.queue.map(toQueueItem)} currentClientId={room.currentClientId} canManageAll canDeleteAll canMoveOwn currentRemainingSec={Math.max(0, (room.state.durationSec ?? 0) - (room.state.positionSec ?? 0))} onRemove={room.removeQueueItem} onMove={room.moveQueueItem} onMoveTop={room.moveQueueItemToTop} />}
          sidebarHistory={
            room.state.history.length > 0 ? (
              <div className="yt-compact-list">
                {room.state.history.map((h) => {
                  const ytId = h.trackId.startsWith('yt_') ? h.trackId.slice(3) : '';
                  return (
                    <div className="song-row" key={`${h.itemId}-${h.completedAt}`}>
                      <div className="track-meta">
                        <div className="track-title">{h.title}</div>
                        <div className="track-sub">{h.singerName}{h.skipped ? ' · Skipped' : ''}</div>
                      </div>
                      {ytId && (
                        <button type="button" className="chip" onClick={() => handleAddYouTube(ytId, h.title, h.singerName, false)}>
                          Again
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="hint-box">No songs played yet in this session.</div>
            )
          }
        />
      ) : (
        <StandaloneRemoteView
          role={room.role} state={room.state} currentClientId={room.currentClientId} canManageAll={room.canManageAll}
          displayHostStage={shouldShowSoloHostStage(room.role, room.state.connectedPeers, Boolean(room.state.current))} rejoinRoomCode={rejoinRoomCode}
          tab={tab} singerName={singerName} peerConnected={room.peerConnected} peerStatus={room.peerStatus}
          reactionCooldown={room.reactionCooldown} reactions={room.reactions} qrDataUrl={room.qrDataUrl} qrUrl={room.qrUrl} joinCodeInput={joinCodeInput}
          showTune={showTune} localPitch={localPitch} availableRates={room.availableRates} theme={theme} amoled={amoled} profile={profile} videoRef={room.videoRef}
          onTabChange={setTab} onSingerNameChange={setSingerName} onJoinCodeInputChange={setJoinCodeInput}
          onJoinRoom={handleJoin} onRetryConnection={room.retryConnection} onSwitchToHost={room.hostNewRoom} onLeaveRoom={() => { room.leaveRoom(); setShowOnboarding(true); }}
          onTogglePartyMode={room.setPartyMode} onToggleRoomLock={room.setRoomLocked} onKickGuest={room.kickGuest} onGovernanceChange={room.setGovernance} onThemeChange={setTheme} onAmoledChange={setAmoled} onProfileUpdated={setProfile}
          onToggleFavorite={handleToggleFavorite} onTogglePin={handleTogglePin} onReserveCached={handleReserveStat}
          onPreview={setInsightPreview} onClearProfile={() => setProfile(clearUserProfile())}
          onAddYouTube={handleAddYouTube} onAddLocalFiles={room.addLocalFiles} onRemove={room.removeQueueItem}
          onMove={room.moveQueueItem} onMoveTop={room.moveQueueItemToTop} onClearQueue={room.clearQueue} onShuffleQueue={room.shuffleQueue} onSeek={room.seekTo} onCommand={handleCommand} onEnded={handleEnded} onTempo={room.setTempo}
          onLocalPitchChange={setLocalPitch} onSetTuneOpen={setShowTune} onSendReaction={room.sendReaction}
          onPlayingChange={room.setHostPlaying} onPlaybackProgress={handleProgress}
          onAvailableRates={room.setAvailableRates} onOpenScanner={() => setShowScanner(true)}
          onOpenOnboarding={() => setShowOnboarding(true)} onOpenSupport={() => { setSupportAutoPrompt(false); setShowSupport(true); }}
          onOpenAdBlocker={() => setShowAdBlocker(true)}
          onNotify={room.flashToast} onNavigate={onNavigate}
        />
      )}
      {room.notifications.length > 0 && (
        <div className="toast-stack" role="status" aria-live="polite">
          {room.notifications.map((toast) => (
            <div className={`toast-banner ${toast.kind === 'reserve' ? 'reserve' : 'info'}`} key={toast.id}>
              {toast.kind === 'reserve' && toast.actor && toast.title ? (
                <>
                  <span className="toast-reserve-head">
                    <span className="toast-reserve-dot" aria-hidden="true" />
                    <strong>{toast.actor}</strong> reserved{toast.meta ? <span className="toast-reserve-meta"> · {toast.meta}</span> : null}
                  </span>
                  <span className="toast-reserve-title">{toast.title}</span>
                </>
              ) : toast.message}
            </div>
          ))}
        </div>
      )}
      {room.role === 'remote' && <GuestTurnModal alert={room.turnAlert} onDismiss={room.dismissTurnAlert} onRestart={() => handleCommand('restart')} onSkip={() => handleCommand('skip')} />}
      {showOnboarding && <OnboardingSheet initialName={singerName} initialStep={hasCompletedOnboarding() ? 2 : 0} requireChoice={room.role === 'none'} rejoinRoomCode={rejoinRoomCode} theme={theme} onThemeChange={setTheme} onFinish={handleOnboardingFinish} />}
      {showScanner && (
        <Suspense fallback={null}>
          <QrScannerSheet open={showScanner} onClose={() => setShowScanner(false)} onScanned={handleJoin} />
        </Suspense>
      )}
      {showSidebar && !(route === '/tv' && room.role === 'host') && (
        <Suspense fallback={null}>
          <SongSidebar open={showSidebar} onClose={() => setShowSidebar(false)} canPickLocalFiles={room.role === 'host'} profile={profile} activeTracks={activeTracks} playedTracks={playedTracks} onProfileUpdated={setProfile} onToggleFavorite={handleToggleFavorite} onTogglePin={handleTogglePin} onReserveCached={handleReserveStat} onPreview={setInsightPreview} onAddYouTube={handleAddYouTube} onAddLocalFiles={room.addLocalFiles} queueItems={room.state.queue.map(toQueueItem)} currentClientId={room.currentClientId} canManageAll={room.canManageAll} canDeleteAll={room.role === 'host'} canMoveOwn onRemoveQueueItem={room.removeQueueItem} onMoveQueueItem={room.moveQueueItem} />
        </Suspense>
      )}
      <SongPreviewSheet track={insightPreview} canPlayNext isFavorite={insightPreview ? isUserFavorite(profile, insightPreview.videoId) : false} isPinned={insightPreview ? Boolean(profile.songs[insightPreview.videoId]?.pinnedCache) : false} onToggleFavorite={handleToggleFavorite} onTogglePin={handleTogglePin} onClose={() => setInsightPreview(null)} onReserve={(r, playNext) => handleAddYouTube(r.videoId, r.title, r.channel, playNext, r.thumbnailUrl, r.durationSec)} />
      {route !== '/tv' && showSupport && (
        <Suspense fallback={null}>
          <SupportAboutSheet open={showSupport} isAutoPrompt={supportAutoPrompt} onClose={() => setShowSupport(false)} onMuteAutoPrompt={() => { saveSupportMuted(); setShowSupport(false); }} />
        </Suspense>
      )}
      {showAdBlocker && (
        <Suspense fallback={null}>
          <AdBlockerGuideModal open={showAdBlocker} onClose={() => setShowAdBlocker(false)} />
        </Suspense>
      )}
    </>
  );
}
