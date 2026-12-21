import { useCallback, useState } from 'react';
import { PairGate } from '../components/PairGate';
import { QueueList } from '../components/QueueList';
import { ToastBanner } from '../components/ToastBanner';
import { VideoStage } from '../components/VideoStage';
import { api } from '../lib/api';
import { formatDuration, formatPitch } from '../lib/format';
import { recordUserValidPlay } from '../lib/userProfile';
import {
  clearStoredSession,
  loadSingerName,
  loadStoredSession,
  saveStoredSession,
  type StoredSession,
} from '../lib/storage';
import { useRoomConnection } from '../lib/useRoomConnection';

export function PlayerPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [session, setSession] = useState<StoredSession | null>(() => loadStoredSession());
  const [pairError, setPairError] = useState<string | null>(null);

  const handleUnauthorized = useCallback(() => {
    clearStoredSession();
    setSession(null);
  }, []);

  const conn = useRoomConnection(session?.sessionToken ?? null, handleUnauthorized);
  const roomState = conn.roomState;

  const handlePair = async (code: string, singerName: string) => {
    setPairError(null);
    try {
      const res = await api.pair({ code, singerName: singerName || 'Phone Player' });
      const next: StoredSession = {
        sessionToken: res.sessionToken,
        clientId: res.clientId,
        singerName: res.singerName,
        isAdmin: res.isAdmin,
        isLocalhost: res.isLocalhost,
      };
      saveStoredSession(next);
      setSession(next);
      conn.setRoomState(res.roomState);
    } catch (err) {
      setPairError(err instanceof Error ? err.message : 'Invalid code');
    }
  };

  const handleHeartbeat = useCallback(
    (positionSec: number, durationSec: number, isPlaying: boolean) => {
      if (!session) return;
      void api.heartbeat(session.sessionToken, { positionSec, durationSec, isPlaying }).catch(() => undefined);
    },
    [session],
  );

  const handleEnded = useCallback(
    (itemId: string) => {
      if (!session) return;
      const cur = roomState?.playback.currentItem;
      if (
        cur &&
        cur.itemId === itemId &&
        cur.source === 'youtube' &&
        cur.trackId.startsWith('yt_') &&
        roomState?.capabilities.youtube &&
        roomState?.capabilities.cache &&
        roomState?.settings.cachePolicy !== 'off'
      ) {
        const videoId = cur.trackId.slice(3);
        const { newlyCached } = recordUserValidPlay({
          videoId,
          title: cur.title,
          channel: cur.subtitle,
          thumbnailUrl: cur.thumbnailUrl,
          durationSec: cur.durationSec,
          source: 'youtube',
        });
        if (newlyCached) {
          void api.cacheTrack(session.sessionToken, videoId).catch(() => undefined);
        }
      }
      void api.command(session.sessionToken, { command: 'ended', itemId }).then(conn.setRoomState).catch(() => undefined);
    },
    [session, conn, roomState],
  );

  const handleError = useCallback(
    (itemId: string, reason: string) => {
      if (!session) return;
      void api
        .command(session.sessionToken, { command: 'report_error', itemId, reason })
        .then(conn.setRoomState)
        .catch(() => undefined);
    },
    [session, conn],
  );

  if (!session) {
    return (
      <PairGate
        title="Himig Touch Player"
        subtitle="Enter the room code to play karaoke directly on this phone or tablet."
        onSubmit={handlePair}
        error={pairError}
        initialSinger={loadSingerName()}
      />
    );
  }

  const isActive = roomState?.activePlayer?.clientId === session.clientId;
  const current = roomState?.playback.currentItem ?? null;
  const canManageAll = session.isAdmin || Boolean(roomState?.settings.partyMode);

  const claimHere = async (force: boolean) => {
    await api.claimPlayer(session.sessionToken, { kind: 'player', label: session.singerName, force });
    const next = await api.state(session.sessionToken);
    conn.setRoomState(next);
  };

  const releaseHere = async () => {
    const next = await api.releasePlayer(session.sessionToken);
    conn.setRoomState(next);
  };

  return (
    <div className="player-shell">
      <div className="player-stage-wrap">
        {isActive && current ? (
          <VideoStage
            playback={roomState!.playback}
            sessionToken={session.sessionToken}
            isActivePlayer={isActive}
            onHeartbeat={handleHeartbeat}
            onEnded={handleEnded}
            onError={handleError}
          />
        ) : (
          <div className="player-empty">
            <strong>{current ? 'Standby — Playing elsewhere' : 'Waiting for songs'}</strong>
            <span style={{ color: 'var(--muted)', fontSize: '0.9rem' }}>
              {roomState?.activePlayer && !isActive
                ? `Active screen: ${roomState.activePlayer.label}`
                : 'Take over playback to sing on this device.'}
            </span>
            <button type="button" className="primary" onClick={() => void claimHere(true)}>
              Play on this screen
            </button>
          </div>
        )}
      </div>

      <div className="player-controls">
        <div className="playback-row">
          <div className="track-meta">
            <div className="track-title">{current ? current.title : 'No song playing'}</div>
            <div className="track-sub">
              {current
                ? `${current.singerName} · ${formatDuration(roomState!.playback.positionSec)} / ${formatDuration(roomState!.playback.durationSec)} · ${formatPitch(roomState!.playback.pitch)}`
                : `Room ${roomState?.roomCode ?? ''}`}
            </div>
          </div>
          <div className="track-actions">
            {isActive ? (
              <button type="button" onClick={() => void releaseHere()}>
                Release
              </button>
            ) : (
              <button type="button" className="primary" onClick={() => void claimHere(true)}>
                Play here
              </button>
            )}
            <button type="button" onClick={() => onNavigate('/remote')}>
              Remote
            </button>
          </div>
        </div>

        <div className="track-actions">
          <button
            type="button"
            disabled={!current || (!isActive && !canManageAll)}
            onClick={() => void api.command(session.sessionToken, { command: 'restart' }).then(conn.setRoomState)}
          >
            ↺ Restart
          </button>
          <button
            type="button"
            className="primary"
            disabled={!current || (!isActive && !canManageAll)}
            onClick={() => void api.command(session.sessionToken, { command: 'toggle' }).then(conn.setRoomState)}
          >
            {roomState?.playback.isPlaying ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            disabled={!current || (!isActive && !canManageAll)}
            onClick={() => void api.command(session.sessionToken, { command: 'skip' }).then(conn.setRoomState)}
          >
            Skip
          </button>
        </div>
      </div>

      <div className="player-drawer">
        <strong style={{ fontSize: '0.95rem' }}>Queue ({roomState?.queue.length ?? 0})</strong>
        {roomState && (
          <QueueList
            items={roomState.queue}
            currentClientId={session.clientId}
            canManageAll={canManageAll}
            onRemove={async (id) => conn.setRoomState(await api.queueRemove(session.sessionToken, id))}
            onMove={async (id, dir) => {
              const ids = roomState.queue.map((i) => i.itemId);
              const idx = ids.indexOf(id);
              const swap = idx + dir;
              if (idx < 0 || swap < 0 || swap >= ids.length) return;
              [ids[idx], ids[swap]] = [ids[swap], ids[idx]];
              conn.setRoomState(await api.queueReorder(session.sessionToken, ids));
            }}
          />
        )}
      </div>

      <ToastBanner notice={conn.latestNotice} onDismiss={conn.clearNotice} />
    </div>
  );
}
