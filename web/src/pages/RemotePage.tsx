import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import type {
  LocalTrack,
  NoticeEvent,
  PlayerCommandType,
  ReactionKind,
  ServerInfo,
  YouTubeResult,
} from '@himig-karaoke/shared';
import { HistoryPanel } from '../components/HistoryPanel';

const AdminSheet = lazy(() =>
  import('../components/AdminSheet').then((m) => ({ default: m.AdminSheet })),
);
import {
  IconClap,
  IconFlame,
  IconHeart,
  IconMic,
  IconPhone,
  IconTv,
} from '../components/Icons';
import { PairGate } from '../components/PairGate';
import { PlaybackBar } from '../components/PlaybackBar';
import { QueueList } from '../components/QueueList';
import { SearchPanel } from '../components/SearchPanel';
import { ToastBanner } from '../components/ToastBanner';
import { api } from '../lib/api';
import {
  clearStoredSession,
  loadSingerName,
  loadStoredSession,
  saveSingerName,
  saveStoredSession,
  type StoredSession,
} from '../lib/storage';
import { useRoomConnection } from '../lib/useRoomConnection';

export function RemotePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [session, setSession] = useState<StoredSession | null>(() => loadStoredSession());
  const [pairError, setPairError] = useState<string | null>(null);
  const [serverInfo, setServerInfo] = useState<ServerInfo | null>(null);
  const [tab, setTab] = useState<'search' | 'queue' | 'history' | 'admin'>('search');
  const [singerName, setSingerName] = useState<string>(() => loadSingerName() || 'Guest');
  const [externalQuery, setExternalQuery] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleUnauthorized = useCallback(() => {
    clearStoredSession();
    setSession(null);
    setPairError('Session expired or revoked. Enter the room code again.');
  }, []);

  const conn = useRoomConnection(session?.sessionToken ?? null, handleUnauthorized);

  useEffect(() => {
    api.info().then(setServerInfo).catch(() => undefined);
  }, []);

  // Auto-pair from QR URL (?code=...&t=...) and clean query params immediately.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const token = params.get('t');
    if (!code && !token) return;

    window.history.replaceState({}, '', window.location.pathname);

    api
      .pair({ code: code ?? undefined, token: token ?? undefined, singerName: loadSingerName() || 'Guest' })
      .then((res) => {
        const next: StoredSession = {
          sessionToken: res.sessionToken,
          clientId: res.clientId,
          singerName: res.singerName,
          isAdmin: res.isAdmin,
          isLocalhost: res.isLocalhost,
        };
        saveStoredSession(next);
        setSession(next);
        setPairError(null);
        conn.setRoomState(res.roomState);
      })
      .catch((err) => {
        setPairError(err instanceof Error ? err.message : 'QR pairing failed');
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleManualPair = async (code: string, name: string) => {
    setPairError(null);
    try {
      const res = await api.pair({ code, singerName: name });
      const next: StoredSession = {
        sessionToken: res.sessionToken,
        clientId: res.clientId,
        singerName: res.singerName,
        isAdmin: res.isAdmin,
        isLocalhost: res.isLocalhost,
      };
      saveStoredSession(next);
      saveSingerName(name);
      setSingerName(name);
      setSession(next);
      conn.setRoomState(res.roomState);
    } catch (err) {
      setPairError(err instanceof Error ? err.message : 'Could not join room');
    }
  };

  if (!session) {
    return (
      <PairGate
        onSubmit={handleManualPair}
        error={pairError}
        initialSinger={loadSingerName()}
      />
    );
  }

  const roomState = conn.roomState;
  const canManageAll =
    session.isAdmin || Boolean(roomState?.settings.partyMode);
  const canControlPlayback =
    canManageAll ||
    roomState?.playback.currentItem?.ownerClientId === session.clientId ||
    roomState?.activePlayer?.clientId === session.clientId;

  const flash = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback((cur) => (cur === msg ? null : cur)), 2500);
  };

  const handleQueueLocal = async (track: LocalTrack, playNext: boolean) => {
    try {
      const res = await api.queueAdd(session.sessionToken, {
        source: 'local',
        trackId: track.id,
        title: track.title,
        subtitle: track.artist,
        singerName,
        durationSec: track.durationSec,
        isVideo: track.isVideo,
        playNext,
        songbookNumber: track.songbookNumber,
      });
      conn.setRoomState(res.roomState);
      flash(`Queued: ${track.title}`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to queue song');
    }
  };

  const handleQueueYouTube = async (track: YouTubeResult, playNext: boolean) => {
    try {
      const res = await api.queueAdd(session.sessionToken, {
        source: 'youtube',
        trackId: track.id,
        title: track.title,
        subtitle: track.channel,
        singerName,
        durationSec: track.durationSec,
        isVideo: true,
        thumbnailUrl: track.thumbnailUrl,
        playNext,
      });
      conn.setRoomState(res.roomState);
      flash(`Queued: ${track.title}`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to queue song');
    }
  };

  const handleRemove = async (itemId: string) => {
    try {
      const next = await api.queueRemove(session.sessionToken, itemId);
      conn.setRoomState(next);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to remove song');
    }
  };

  const handleMove = async (itemId: string, direction: -1 | 1) => {
    if (!roomState) return;
    const ids = roomState.queue.map((i) => i.itemId);
    const idx = ids.indexOf(itemId);
    const swap = idx + direction;
    if (idx === -1 || swap < 0 || swap >= ids.length) return;
    [ids[idx], ids[swap]] = [ids[swap], ids[idx]];
    try {
      const next = await api.queueReorder(session.sessionToken, ids);
      conn.setRoomState(next);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to reorder queue');
    }
  };

  const handleCommand = async (command: PlayerCommandType, value?: number | string) => {
    try {
      const next = await api.command(session.sessionToken, { command, value });
      conn.setRoomState(next);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Command failed');
    }
  };

  const handleReaction = async (kind: ReactionKind) => {
    try {
      await api.reaction(session.sessionToken, { kind, singerName });
    } catch {
      // ignore reaction cooldown 429 cleanly
    }
  };

  const handleRetryFailed = async (notice: NoticeEvent) => {
    const failed = notice.failedItem;
    if (!failed) return;
    conn.clearNotice();
    try {
      const res = await api.queueAdd(session.sessionToken, {
        source: failed.source,
        trackId: failed.trackId,
        title: failed.title,
        singerName: failed.singerName,
        playNext: true,
      });
      conn.setRoomState(res.roomState);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Failed to retry song');
    }
  };

  const handleSearchAlternate = (notice: NoticeEvent) => {
    const query = notice.failedItem?.searchQuery;
    conn.clearNotice();
    if (!query) return;
    setTab('search');
    setExternalQuery(query);
  };

  return (
    <div className="remote-shell">
      <header className="remote-header">
        <div className="remote-brand">
          <span className="brand-mark"><img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="Himig Karaoke" /></span>
          <div className="remote-brand-text">
            <strong>Himig Karaoke</strong>
            <span>
              <span className={`status-dot ${conn.connected ? 'online' : ''}`} />
              {roomState ? roomState.roomCode : 'Connecting...'}
            </span>
          </div>
        </div>
        <div className="remote-header-actions">
          <button type="button" onClick={() => onNavigate('/player')}>
            <IconPhone size={14} /> Player
          </button>
          <button type="button" onClick={() => onNavigate('/tv')}>
            <IconTv size={14} /> TV
          </button>
        </div>
      </header>

      <div className="quick-strip">
        <label className="singer-pill" htmlFor="singer-input">
          <IconMic size={15} />
          <input
            id="singer-input"
            type="text"
            maxLength={32}
            placeholder="Your name"
            value={singerName}
            onChange={(e) => {
              setSingerName(e.target.value);
              saveSingerName(e.target.value);
            }}
          />
        </label>
        <div className="reaction-bar">
          <button type="button" aria-label="Applause" onClick={() => void handleReaction('clap')}><IconClap size={16} /></button>
          <button type="button" aria-label="Love" onClick={() => void handleReaction('heart')}><IconHeart size={16} /></button>
          <button type="button" aria-label="Fire" onClick={() => void handleReaction('fire')}><IconFlame size={16} /></button>
          <button type="button" aria-label="Encore" onClick={() => void handleReaction('encore')}><IconMic size={16} /></button>
        </div>
      </div>

      {feedback && <div className="hint-box">{feedback}</div>}

      <nav className="tab-bar" aria-label="Remote views">
        <button type="button" className={tab === 'search' ? 'active' : ''} onClick={() => setTab('search')}>
          Search
        </button>
        <button type="button" className={tab === 'queue' ? 'active' : ''} onClick={() => setTab('queue')}>
          Queue ({roomState?.queue.length ?? 0})
        </button>
        <button type="button" className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>
          History
        </button>
        <button type="button" className={tab === 'admin' ? 'active' : ''} onClick={() => setTab('admin')}>
          Host
        </button>
      </nav>

      {tab === 'search' && roomState && (
        <SearchPanel
          token={session.sessionToken}
          capabilities={roomState.capabilities}
          singerName={singerName}
          canPlayNext={canManageAll}
          onQueueLocal={handleQueueLocal}
          onQueueYouTube={handleQueueYouTube}
          externalSearchQuery={externalQuery}
          onConsumeExternalQuery={() => setExternalQuery(null)}
        />
      )}

      {tab === 'queue' && roomState && (
        <QueueList
          items={roomState.queue}
          currentClientId={session.clientId}
          canManageAll={canManageAll}
          onRemove={handleRemove}
          onMove={handleMove}
        />
      )}

      {tab === 'history' && <HistoryPanel token={session.sessionToken} />}

      {tab === 'admin' && roomState && (
        <Suspense fallback={null}>
          <AdminSheet
            token={session.sessionToken}
            isAdmin={session.isAdmin}
            roomState={roomState}
            serverInfo={serverInfo}
            onUnlocked={() => {
              const next = { ...session, isAdmin: true };
              saveStoredSession(next);
              setSession(next);
            }}
            onStateUpdate={conn.setRoomState}
          />
        </Suspense>
      )}

      {roomState && (
        <PlaybackBar
          playback={roomState.playback}
          capabilities={roomState.capabilities}
          canControl={canControlPlayback}
          onCommand={handleCommand}
        />
      )}

      <ToastBanner
        notice={conn.latestNotice}
        onDismiss={conn.clearNotice}
        onRetry={(n) => void handleRetryFailed(n)}
        onSearchAlternate={handleSearchAlternate}
      />
    </div>
  );
}
