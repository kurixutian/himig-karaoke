import { useCallback, useEffect, useState } from 'react';
import type { ReactionEvent } from '@himig-karaoke/shared';
import { PairGate } from '../components/PairGate';
import { ToastBanner } from '../components/ToastBanner';
import { VideoStage } from '../components/VideoStage';
import { TvClock } from '../components/tv/TvClock';
import { api } from '../lib/api';
import { formatPitch, reactionLabel } from '../lib/format';
import { renderQrDataUrl } from '../lib/qr';
import { recordUserValidPlay } from '../lib/userProfile';
import {
  clearStoredSession,
  loadStoredSession,
  saveStoredSession,
  type StoredSession,
} from '../lib/storage';
import { useRoomConnection } from '../lib/useRoomConnection';

export function TvPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [session, setSession] = useState<StoredSession | null>(() => loadStoredSession());
  const [pairError, setPairError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [hudVisible, setHudVisible] = useState(true);
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);

  const handleUnauthorized = useCallback(() => {
    clearStoredSession();
    setSession(null);
  }, []);

  const conn = useRoomConnection(session?.sessionToken ?? null, handleUnauthorized);
  const roomState = conn.roomState;

  // Auto-pair localhost TV screens seamlessly without requiring manual code entry.
  useEffect(() => {
    if (session) return;
    api
      .pair({ singerName: 'TV Screen' })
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
        conn.setRoomState(res.roomState);
      })
      .catch(() => {
        // Non-localhost TV device: falls back cleanly to room code PairGate.
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  // Claim active player slot when TV opens (does not steal from an active player unless forced).
  useEffect(() => {
    if (!session) return;
    api
      .claimPlayer(session.sessionToken, { kind: 'tv', label: 'TV Screen', force: false })
      .then((res) => {
        if (res.activePlayer) {
          void api.state(session.sessionToken).then(conn.setRoomState).catch(() => undefined);
        }
      })
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.sessionToken]);

  useEffect(() => {
    const url = roomState?.remoteQrUrl;
    if (!url) return;
    renderQrDataUrl(url).then(setQrDataUrl).catch(() => undefined);
  }, [roomState?.remoteQrUrl]);

  useEffect(() => {
    if (!roomState?.playback.currentItem) {
      setHudVisible(true);
      return;
    }
    setHudVisible(true);
    const timer = window.setTimeout(() => setHudVisible(false), 6000);
    return () => window.clearTimeout(timer);
  }, [roomState?.playback.currentItem?.itemId, roomState?.playback.pitch]);

  useEffect(() => {
    const r = conn.latestReaction;
    if (!r) return;
    setReactions((prev) => [...prev.slice(-3), r]);
    const timer = window.setTimeout(() => {
      setReactions((prev) => prev.filter((item) => item.id !== r.id));
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [conn.latestReaction]);

  // D-pad / keyboard remote bindings (Space/Enter toggle, Right skip, Left restart, Up/Down HUD).
  useEffect(() => {
    if (!session) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || target?.isContentEditable) return;
      setHudVisible(true);
      if (e.key === ' ' || e.key === 'MediaPlayPause') {
        e.preventDefault();
        void api.command(session.sessionToken, { command: 'toggle' }).then(conn.setRoomState).catch(() => undefined);
      } else if (e.key === 'ArrowRight' || e.key === 'MediaTrackNext') {
        void api.command(session.sessionToken, { command: 'skip' }).then(conn.setRoomState).catch(() => undefined);
      } else if (e.key === 'ArrowLeft' || e.key === 'MediaTrackPrevious') {
        void api.command(session.sessionToken, { command: 'restart' }).then(conn.setRoomState).catch(() => undefined);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session, conn]);

  const handleManualPair = async (code: string, singerName: string) => {
    setPairError(null);
    try {
      const res = await api.pair({ code, singerName: singerName || 'TV Screen' });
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

  const handleTakeOver = async () => {
    if (!session) return;
    await api.claimPlayer(session.sessionToken, { kind: 'tv', label: 'TV Screen', force: true });
    const next = await api.state(session.sessionToken);
    conn.setRoomState(next);
  };

  if (!session) {
    return (
      <PairGate
        title="Himig Karaoke TV"
        subtitle="Open on the host computer to auto-pair, or enter the room code below."
        onSubmit={handleManualPair}
        error={pairError}
        initialSinger="TV Screen"
      />
    );
  }

  const isActivePlayer = roomState?.activePlayer?.clientId === session.clientId;
  const current = roomState?.playback.currentItem ?? null;
  const upNext = roomState?.queue[0] ?? null;

  return (
    <div className="tv-root" onMouseMove={() => setHudVisible(true)}>
      {current && isActivePlayer ? (
        <div className="tv-video-stage">
          {current.isVideo ? (
            <VideoStage
              playback={roomState!.playback}
              sessionToken={session.sessionToken}
              isActivePlayer={isActivePlayer}
              onHeartbeat={handleHeartbeat}
              onEnded={handleEnded}
              onError={handleError}
            />
          ) : (
            <div className="tv-audio-poster">
              <VideoStage
                playback={roomState!.playback}
                sessionToken={session.sessionToken}
                isActivePlayer={isActivePlayer}
                onHeartbeat={handleHeartbeat}
                onEnded={handleEnded}
                onError={handleError}
              />
              <h2>{current.title}</h2>
              <p style={{ color: 'var(--muted)', fontSize: '1.4rem' }}>{current.singerName}</p>
            </div>
          )}

          {hudVisible && (
            <>
              <div className="tv-hud-top">
                <div className="tv-hud-chip">
                  Now Singing: <strong>{current.singerName}</strong> — {current.title}
                </div>
                <div className="tv-hud-chip">
                  {formatPitch(roomState!.playback.pitch)} · Code: <strong>{roomState!.roomCode}</strong>
                </div>
              </div>
              {upNext && (
                <div className="tv-hud-bottom">
                  <div className="tv-hud-chip">
                    Up Next: <strong>{upNext.singerName}</strong> — {upNext.title}
                  </div>
                </div>
              )}
              <div className="tv-dpad-bar">
                <button
                  type="button"
                  onClick={() => void api.command(session.sessionToken, { command: 'restart' }).then(conn.setRoomState).catch(() => undefined)}
                >
                  Restart
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => void api.command(session.sessionToken, { command: 'toggle' }).then(conn.setRoomState).catch(() => undefined)}
                >
                  {roomState!.playback.isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  type="button"
                  onClick={() => void api.command(session.sessionToken, { command: 'skip' }).then(conn.setRoomState).catch(() => undefined)}
                >
                  Skip
                </button>
                <button type="button" onClick={() => onNavigate('/remote')}>
                  Remote
                </button>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="tv-splash">
          <div>
            <h1 className="tv-brand-title">
              Himig <span>Karaoke</span>
            </h1>
            {(roomState?.settings.showSplashClock ?? true) && <TvClock />}

            <div className="tv-code-block">
              <div className="tv-code-label">Scan QR or enter room code</div>
              <div className="tv-room-code">{roomState?.roomCode ?? '-----'}</div>
              {!roomState?.settings.hideSplashUrl && roomState?.hostUrl && (
                <div className="tv-url-line">{roomState.hostUrl}/remote</div>
              )}
            </div>

            <p className="tv-wifi-hint">
              Can&apos;t open? Make sure your phone is on the same Wi-Fi and not using mobile data or a VPN.
            </p>

            <div className="track-actions">
              {!isActivePlayer && (
                <button type="button" className="primary" onClick={() => void handleTakeOver()}>
                  Play on this screen
                </button>
              )}
              <button type="button" onClick={() => onNavigate('/remote')}>
                Open Remote
              </button>
            </div>
          </div>

          <div className="tv-qr-panel">
            <div className="tv-qr-frame">
              {qrDataUrl && (
                <img
                  src={qrDataUrl}
                  alt="QR code to open phone remote"
                  style={{ width: '100%', height: '100%', display: 'block' }}
                />
              )}
            </div>
            <div className="tv-up-next-box">
              <h3>Up Next ({roomState?.queue.length ?? 0})</h3>
              {roomState && roomState.queue.length > 0 ? (
                roomState.queue.slice(0, 4).map((q, idx) => (
                  <div className="tv-up-next-item" key={q.itemId}>
                    {idx + 1}. {q.singerName} — {q.title}
                  </div>
                ))
              ) : (
                <div className="tv-up-next-item" style={{ color: 'var(--muted)' }}>
                  Scan the QR code to add the first song!
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {!isActivePlayer && current && roomState?.activePlayer && (
        <div className="tv-standby-bar">
          <h2>Standby Mode</h2>
          <p>Playing on: {roomState.activePlayer.label}</p>
          <button type="button" className="primary" onClick={() => void handleTakeOver()}>
            Play on this screen
          </button>
        </div>
      )}

      {reactions.length > 0 && (
        <div className="tv-reaction-stack" aria-live="polite">
          {reactions.map((r) => (
            <div key={r.id} className="tv-reaction-item">
              {reactionLabel(r.kind)} · {r.singerName}
            </div>
          ))}
        </div>
      )}

      <ToastBanner notice={conn.latestNotice} onDismiss={conn.clearNotice} />
    </div>
  );
}
