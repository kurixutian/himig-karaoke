import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactionEvent, ReactionKind, YouTubeResult } from '@himig-karaoke/shared';
import { renderQrSvg } from '../lib/qr';
import { loadSingerName, saveSingerName } from '../lib/storage';
import {
  clearUserProfile,
  isUserFavorite,
  loadUserProfile,
  recordUserSongPlay,
  toggleUserFavorite,
  type UserProfileData,
} from '../lib/userProfile';
import {
  BrowserHostPeer,
  BrowserRemotePeer,
  REACTION_COOLDOWN_MS,
  buildStaticQrUrl,
  createInitialStandaloneState,
  generateRoomCode,
  makeReaction,
  randomId,
  toQueueItem,
  type P2PMessage,
  type StandaloneState,
  type StandaloneTrack,
} from '../lib/webKaraoke';
import { buildYouTubeEmbedUrl } from '../lib/webYoutube';
import {
  IconClap,
  IconFlame,
  IconHeart,
  IconMic,
  IconMonitor,
  IconMusic,
  IconQr,
  IconRestart,
  IconSkip,
  IconSliders,
  IconUsers,
} from './Icons';
import {
  MATERIAL_THEMES,
  OnboardingSheet,
  applyTheme,
  hasCompletedOnboarding,
  loadTheme,
  type MaterialTheme,
  type RoomChoice,
} from './OnboardingSheet';
import { QrScannerSheet } from './QrScannerSheet';
import { QueueList } from './QueueList';
import { SongPreviewSheet } from './SongPreviewSheet';
import { SongSidebar } from './SongSidebar';
import {
  SUPPORT_MUTED_KEY,
  SUPPORT_SONG_COUNT_KEY,
  SupportAboutSheet,
} from './SupportAboutSheet';
import { StandaloneSearch } from './StandaloneSearch';
import { UserInsightsPanel } from './UserInsightsPanel';

function ReactionGlyph({ kind, size = 16 }: { kind: ReactionKind; size?: number }) {
  if (kind === 'clap') return <IconClap size={size} />;
  if (kind === 'heart') return <IconHeart size={size} />;
  if (kind === 'fire') return <IconFlame size={size} />;
  return <IconMic size={size} />;
}

interface StandaloneKaraokeProps {
  route: '/remote' | '/tv' | '/player';
  basePrefix: string;
  onNavigate: (path: string) => void;
}

export function StandaloneKaraoke({ route, basePrefix, onNavigate }: StandaloneKaraokeProps) {
  const queryCode = useMemo(() => {
    const raw = new URLSearchParams(window.location.search).get('code');
    return raw ? raw.trim().toUpperCase() : null;
  }, []);

  const [role, setRole] = useState<'none' | 'host' | 'remote'>(() =>
    queryCode ? 'remote' : 'none',
  );
  const [joinCodeInput, setJoinCodeInput] = useState(queryCode ?? '');
  const [tab, setTab] = useState<'search' | 'queue' | 'history' | 'host'>('search');
  const [singerName, setSingerName] = useState(() => loadSingerName() || 'Guest');
  const [peerStatus, setPeerStatus] = useState('Not in a room');
  const [peerConnected, setPeerConnected] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [embedBlocked, setEmbedBlocked] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(() => !queryCode);
  const onboardInitialStep: 0 | 2 = hasCompletedOnboarding() ? 2 : 0;
  const [showScanner, setShowScanner] = useState(false);
  const [showSidebar, setShowSidebar] = useState(false);
  const [showSupport, setShowSupport] = useState(false);
  const [supportAutoPrompt, setSupportAutoPrompt] = useState(false);
  const lastCountedSongIdRef = useRef<string | null>(null);
  const [showTune, setShowTune] = useState(false);
  const [localPitch, setLocalPitch] = useState(0);
  const [reactionCooldown, setReactionCooldown] = useState(false);
  const [theme, setTheme] = useState<MaterialTheme>(() => loadTheme());
  const [profile, setProfile] = useState<UserProfileData>(() => loadUserProfile());
  const [insightPreview, setInsightPreview] = useState<YouTubeResult | null>(null);
  const [qrSvg, setQrSvg] = useState('');
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  );

  const [state, setState] = useState<StandaloneState>(() =>
    createInitialStandaloneState(queryCode ? queryCode : generateRoomCode()),
  );
  const stateRef = useRef(state);
  stateRef.current = state;
  const lastPeerReactionRef = useRef<Map<string, number>>(new Map());

  const hostPeerRef = useRef<BrowserHostPeer | null>(null);
  const remotePeerRef = useRef<BrowserRemotePeer | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const handleToggleFavorite = useCallback((track: YouTubeResult) => {
    setProfile(toggleUserFavorite(track));
  }, []);

  const flashToast = useCallback((msg: string) => {
    setActionToast(msg);
    window.setTimeout(() => setActionToast((cur) => (cur === msg ? null : cur)), 3200);
  }, []);

  const showReaction = useCallback((r: ReactionEvent) => {
    setReactions((prev) => [...prev.slice(-6), r]);
    window.setTimeout(() => setReactions((prev) => prev.filter((x) => x.id !== r.id)), 2900);
  }, []);

  const broadcastState = useCallback((next: StandaloneState) => {
    hostPeerRef.current?.broadcast({ type: 'state', state: next });
  }, []);

  const updateHostState = useCallback(
    (updater: (prev: StandaloneState) => StandaloneState) => {
      setState((prev) => {
        const next = updater(prev);
        broadcastState(next);
        return next;
      });
    },
    [broadcastState],
  );

  const addTrackHost = useCallback(
    (track: StandaloneTrack, playNext = false) => {
      updateHostState((prev) => {
        const queue = playNext ? [track, ...prev.queue] : [...prev.queue, track];
        if (!prev.current) {
          const [first, ...rest] = queue;
          return { ...prev, current: first ?? null, queue: rest, isPlaying: Boolean(first) };
        }
        return { ...prev, queue };
      });
    },
    [updateHostState],
  );

  const advanceHost = useCallback(
    (skipped: boolean) => {
      updateHostState((prev) => {
        const history = prev.current
          ? [
              {
                itemId: prev.current.id,
                trackId: prev.current.videoId ? `yt_${prev.current.videoId}` : prev.current.id,
                source: prev.current.source,
                title: prev.current.title,
                singerName: prev.current.singerName,
                completedAt: Date.now(),
                skipped,
                failed: false,
              },
              ...prev.history,
            ].slice(0, 100)
          : prev.history;

        const [next, ...rest] = prev.queue;
        return {
          ...prev,
          current: next ?? null,
          queue: rest,
          isPlaying: Boolean(next),
          history,
        };
      });
    },
    [updateHostState],
  );

  const handleIncomingHostMsg = useCallback(
    (msg: P2PMessage, peerId = 'host') => {
      switch (msg.type) {
        case 'add_yt':
          addTrackHost(
            {
              id: randomId('q'),
              source: 'youtube',
              title: msg.title,
              subtitle: msg.subtitle,
              singerName: msg.singerName,
              videoId: msg.videoId,
              thumbnailUrl: msg.thumbnailUrl ?? `https://i.ytimg.com/vi/${msg.videoId}/hqdefault.jpg`,
              isVideo: true,
              durationSec: null,
              addedAt: Date.now(),
            },
            Boolean(msg.playNext),
          );
          break;
        case 'remove':
          updateHostState((prev) => ({
            ...prev,
            queue: prev.queue.filter((i) => i.id !== msg.id),
          }));
          break;
        case 'move':
          updateHostState((prev) => {
            const list = [...prev.queue];
            const idx = list.findIndex((i) => i.id === msg.id);
            const swap = idx + msg.dir;
            if (idx < 0 || swap < 0 || swap >= list.length) return prev;
            [list[idx], list[swap]] = [list[swap], list[idx]];
            return { ...prev, queue: list };
          });
          break;
        case 'cmd':
          if (msg.command === 'skip') advanceHost(true);
          else if (msg.command === 'ended') advanceHost(false);
          else if (msg.command === 'restart' && videoRef.current) videoRef.current.currentTime = 0;
          else if (msg.command === 'toggle') {
            updateHostState((prev) => ({ ...prev, isPlaying: !prev.isPlaying }));
          }
          else if (msg.command === 'tempo' && typeof msg.tempo === 'number' && Number.isFinite(msg.tempo)) {
            updateHostState((prev) => ({ ...prev, tempo: msg.tempo! }));
          }
          break;
        case 'send_reaction': {
          // Server/host-side anti-spam cooldown per peer.
          const now = Date.now();
          const last = lastPeerReactionRef.current.get(peerId) ?? 0;
          if (now - last < 1500) break;
          lastPeerReactionRef.current.set(peerId, now);
          const r = makeReaction(msg.kind, msg.singerName);
          showReaction(r);
          hostPeerRef.current?.broadcast({ type: 'reaction', reaction: r });
          break;
        }
      }
    },
    [addTrackHost, advanceHost, showReaction, updateHostState],
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (role !== 'host') return;
    const peer = new BrowserHostPeer(
      stateRef.current.roomCode,
      handleIncomingHostMsg,
      (count) => {
        setState((prev) => {
          const next = { ...prev, connectedPeers: count };
          peer.broadcast({ type: 'state', state: next });
          return next;
        });
      },
      (status) => {
        setPeerStatus(status);
        setPeerConnected(true);
      },
    );
    hostPeerRef.current = peer;
    peer.start();
    return () => {
      peer.stop();
      hostPeerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);

  useEffect(() => {
    if (role !== 'remote' || !state.roomCode) return;
    const peer = new BrowserRemotePeer(
      state.roomCode,
      (msg) => {
        if (msg.type === 'state') setState(msg.state);
        else if (msg.type === 'reaction') showReaction(msg.reaction);
      },
      (ok, status) => {
        setPeerConnected(ok);
        setPeerStatus(status);
      },
    );
    remotePeerRef.current = peer;
    peer.connect();
    return () => {
      peer.stop();
      remotePeerRef.current = null;
    };
  }, [role, state.roomCode, showReaction]);

  const qrUrl = useMemo(
    () => buildStaticQrUrl(basePrefix, state.roomCode),
    [basePrefix, state.roomCode],
  );

  useEffect(() => {
    renderQrSvg(qrUrl).then(setQrSvg).catch(() => undefined);
  }, [qrUrl]);

  // Apply tempo live on local <video> (plus pitch-via-rate) and YouTube iframe via postMessage.
  useEffect(() => {
    const el = videoRef.current;
    if (el && state.current?.objectUrl) {
      const pitchRatio = Math.pow(2, localPitch / 12);
      el.playbackRate = Math.max(0.5, Math.min(2, state.tempo * (localPitch === 0 ? 1 : pitchRatio)));
      if ('preservesPitch' in el) {
        (el as HTMLVideoElement & { preservesPitch: boolean }).preservesPitch = localPitch === 0;
      }
    }
    const frame = iframeRef.current;
    if (frame && state.current?.source === 'youtube') {
      try {
        frame.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [state.tempo] }),
          '*',
        );
      } catch {
        // ignore cross-origin before ready
      }
    }
  }, [state.tempo, state.current?.id, state.current?.objectUrl, state.current?.source, localPitch]);

  // Detect YouTube iframe owner-block errors (100/101/150) via postMessage API.
  useEffect(() => {
    setEmbedBlocked(false);
    const onMsg = (e: MessageEvent) => {
      if (typeof e.origin !== 'string' || !e.origin.includes('youtube.com')) return;
      try {
        const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
        if (data?.event === 'onError' && [100, 101, 150].includes(Number(data.info))) {
          setEmbedBlocked(true);
        }
      } catch {
        // ignore unrelated postMessage frames
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [state.current?.id]);

  // Show optional Support & About modal every 3 unique songs played (unless muted).
  useEffect(() => {
    const id = state.current?.id;
    if (!id || id === lastCountedSongIdRef.current) return;
    lastCountedSongIdRef.current = id;
    try {
      if (localStorage.getItem(SUPPORT_MUTED_KEY) === '1') return;
      const next = (Number(localStorage.getItem(SUPPORT_SONG_COUNT_KEY)) || 0) + 1;
      localStorage.setItem(SUPPORT_SONG_COUNT_KEY, String(next));
      if (next % 3 === 0) {
        setSupportAutoPrompt(true);
        setShowSupport(true);
      }
    } catch {
      // ignore storage errors in private browsing
    }
  }, [state.current?.id]);

  const handleAddYouTube = (
    videoId: string,
    title: string,
    channel: string,
    playNext: boolean,
    thumbnailUrl?: string,
    durationSec?: number | null,
  ) => {
    const thumb = thumbnailUrl ?? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    if (role === 'none') {
      setShowOnboarding(true);
      flashToast('Choose Host a room or Join a room first.');
      return;
    }
    // Per-user local listening history & On Repeat counter (saved in this device's browser).
    setProfile(recordUserSongPlay({ videoId, title, channel, thumbnailUrl: thumb, durationSec }));
    if (role === 'remote') {
      const sent = remotePeerRef.current?.send({
        type: 'add_yt',
        videoId,
        title,
        subtitle: channel,
        singerName,
        thumbnailUrl: thumb,
        playNext,
      });
      if (!sent) {
        flashToast('Not connected to TV room yet. Wait for green dot or switch to Host.');
      } else {
        flashToast(`Sent "${title}" to queue.`);
      }
      return;
    }
    addTrackHost(
      {
        id: randomId('q'),
        source: 'youtube',
        title,
        subtitle: channel,
        singerName,
        videoId,
        thumbnailUrl: thumb,
        isVideo: true,
        durationSec: null,
        addedAt: Date.now(),
      },
      playNext,
    );
  };

  const handleAddLocalFiles = (files: FileList) => {
    Array.from(files).forEach((file) => {
      addTrackHost({
        id: randomId('loc'),
        source: 'local',
        title: file.name.replace(/\.[^.]+$/, ''),
        subtitle: 'Local File',
        singerName,
        objectUrl: URL.createObjectURL(file),
        isVideo: file.type.startsWith('video/') || /\.(mp4|mkv|webm)$/i.test(file.name),
        durationSec: null,
        addedAt: Date.now(),
      });
    });
  };

  const handleRemove = async (id: string) => {
    if (role === 'remote') {
      remotePeerRef.current?.send({ type: 'remove', id });
      return;
    }
    updateHostState((prev) => ({ ...prev, queue: prev.queue.filter((i) => i.id !== id) }));
  };

  const handleMove = async (id: string, dir: -1 | 1) => {
    if (role === 'remote') {
      remotePeerRef.current?.send({ type: 'move', id, dir });
      return;
    }
    handleIncomingHostMsg({ type: 'move', id, dir });
  };

  const sendReaction = (kind: ReactionKind) => {
    if (reactionCooldown) return;
    setReactionCooldown(true);
    window.setTimeout(() => setReactionCooldown(false), REACTION_COOLDOWN_MS);
    if (role === 'remote') {
      const sent = remotePeerRef.current?.send({ type: 'send_reaction', kind, singerName });
      if (!sent) flashToast('Not connected to host room yet.');
      return;
    }
    const r = makeReaction(kind, singerName);
    showReaction(r);
    hostPeerRef.current?.broadcast({ type: 'reaction', reaction: r });
  };

  const joinRoomByCode = useCallback((code: string) => {
    const clean = code.trim().toUpperCase();
    if (clean.length < 4) return;
    setJoinCodeInput(clean);
    setState(createInitialStandaloneState(clean));
    setPeerConnected(false);
    setRole('remote');
    setTab('search');
    flashToast(`Joining room ${clean}...`);
  }, [flashToast]);

  const handleOnboardingFinish = (name: string, choice: RoomChoice, roomCode?: string) => {
    setSingerName(name);
    saveSingerName(name);
    setShowOnboarding(false);
    if (choice === 'host') {
      setState(createInitialStandaloneState(generateRoomCode()));
      setRole('host');
      setPeerConnected(true);
      onNavigate('/tv'); // Jump straight to QR + room code screen
    } else if (choice === 'scan') {
      setShowScanner(true);
    } else if (roomCode) {
      joinRoomByCode(roomCode);
    } else {
      setRole('none');
      setTab('host');
    }
  };

  const handleLeaveRoom = () => {
    hostPeerRef.current?.stop();
    hostPeerRef.current = null;
    remotePeerRef.current?.stop();
    remotePeerRef.current = null;
    setRole('none');
    setPeerConnected(false);
    setPeerStatus('Not in a room');
    setState(createInitialStandaloneState(generateRoomCode()));
    setShowOnboarding(true);
  };

  const handleTempo = (tempo: number) => {
    if (role === 'remote') {
      remotePeerRef.current?.send({ type: 'cmd', command: 'tempo', tempo });
      return;
    }
    updateHostState((prev) => ({ ...prev, tempo }));
  };

  const handleCmd = (command: 'toggle' | 'skip' | 'restart' | 'ended') => {
    if (role === 'remote') {
      remotePeerRef.current?.send({ type: 'cmd', command });
      return;
    }
    handleIncomingHostMsg({ type: 'cmd', command });
  };

  const renderStage = () => {
    const cur = state.current;
    if (!cur) return null;
    if (cur.source === 'youtube' && cur.videoId) {
      return (
        <iframe
          key={cur.id}
          ref={iframeRef}
          title={cur.title}
          src={buildYouTubeEmbedUrl(cur.videoId)}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          style={{ width: '100%', height: '100%', border: 'none', background: '#000' }}
        />
      );
    }
    if (cur.objectUrl) {
      return (
        <video
          key={cur.id}
          ref={videoRef}
          src={cur.objectUrl}
          controls
          playsInline
          autoPlay
          onEnded={() => advanceHost(false)}
          style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
        />
      );
    }
    return null;
  };

  if (route === '/tv' && role === 'host') {
    return (
      <div className="tv-root">
        {state.current ? (
          <div className="tv-video-stage">
            {renderStage()}
            <div className="tv-hud-top">
              <div className="tv-hud-chip">
                Now Singing: <strong>{state.current.singerName}</strong> — {state.current.title}
              </div>
              <div className="tv-hud-chip">
                Room <strong>{state.roomCode}</strong>
              </div>
            </div>
            <div className="tv-dpad-bar">
              <button type="button" onClick={() => setShowSidebar(true)}>
                <IconMusic size={15} /> Songs
              </button>
              <button type="button" onClick={() => handleCmd('restart')}>Restart</button>
              <button type="button" className="primary" onClick={() => handleCmd('skip')}>
                Next Song
              </button>
              <button type="button" onClick={() => onNavigate('/remote')}>Controls</button>
            </div>
            {embedBlocked && (
              <div className="tv-standby-bar">
                <h2>Video Unavailable</h2>
                <p>The owner blocked embedding this video. Try another karaoke version.</p>
                <button type="button" className="primary" onClick={() => handleCmd('skip')}>
                  Skip to Next
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="tv-splash">
            <div>
              <h1 className="tv-brand-title">Himig <span>Karaoke</span></h1>
              <div className="tv-clock">{clock}</div>
              <div className="tv-code-block">
                <div className="tv-code-label">Scan QR or enter room code</div>
                <div className="tv-room-code">{state.roomCode}</div>
                <div className="tv-url-line">{qrUrl.split('?')[0]}</div>
              </div>
              <p className="tv-wifi-hint">{peerStatus}</p>
              <div className="track-actions">
                <button type="button" className="primary" onClick={() => setShowSidebar(true)}>
                  <IconMusic size={16} /> Songs
                </button>
                <button type="button" onClick={() => onNavigate('/remote')}>
                  Controls
                </button>
                <button type="button" onClick={() => setShowScanner(true)}>
                  <IconQr size={16} /> Scan QR
                </button>
              </div>
            </div>
            <div className="tv-qr-panel">
              <div className="tv-qr-frame" dangerouslySetInnerHTML={{ __html: qrSvg }} />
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
        {reactions.length > 0 && (
          <div className="tv-reaction-stack" aria-live="polite">
            {reactions.map((r) => (
              <div key={r.id} className="meet-reaction-bubble">
                <ReactionGlyph kind={r.kind} size={16} />
                <span>{r.singerName}</span>
              </div>
            ))}
          </div>
        )}
        {actionToast && (
          <div className="toast-banner info" role="status" aria-live="polite">
            <div>{actionToast}</div>
          </div>
        )}
        {showOnboarding && (
          <OnboardingSheet
            initialName={singerName}
            initialStep={onboardInitialStep}
            requireChoice={false}
            theme={theme}
            onThemeChange={(t) => {
              setTheme(t);
              applyTheme(t);
            }}
            onFinish={handleOnboardingFinish}
          />
        )}
        <QrScannerSheet
          open={showScanner}
          onClose={() => setShowScanner(false)}
          onScanned={joinRoomByCode}
        />
        <SongSidebar
          open={showSidebar}
          onClose={() => setShowSidebar(false)}
          canPickLocalFiles
          profile={profile}
          onProfileUpdated={setProfile}
          onToggleFavorite={handleToggleFavorite}
          onPreview={setInsightPreview}
          onAddYouTube={handleAddYouTube}
          onAddLocalFiles={handleAddLocalFiles}
          queueItems={state.queue.map(toQueueItem)}
          onRemoveQueueItem={handleRemove}
          onMoveQueueItem={handleMove}
        />
        <SongPreviewSheet
          track={insightPreview}
          canPlayNext
          isFavorite={insightPreview ? isUserFavorite(profile, insightPreview.videoId) : false}
          onToggleFavorite={handleToggleFavorite}
          onClose={() => setInsightPreview(null)}
          onReserve={(r, playNext) =>
            handleAddYouTube(r.videoId, r.title, r.channel, playNext, r.thumbnailUrl, r.durationSec)
          }
        />
      </div>
    );
  }

  return (
    <div className="remote-shell">
      <header className="remote-header">
        <div className="remote-brand">
          <span className="brand-mark"><IconMic size={16} /></span>
          <div className="remote-brand-text">
            <strong>Himig Karaoke</strong>
            <span>
              <span className={`status-dot ${peerConnected ? 'online' : ''}`} />
              {role === 'none'
                ? 'Not in a room'
                : `${state.roomCode} · ${role === 'remote' ? (peerConnected ? 'Remote' : 'Connecting') : `${state.connectedPeers} linked`}`}
            </span>
          </div>
        </div>
        <div className="remote-header-actions">
          <button
            type="button"
            onClick={() => setShowSidebar(true)}
            aria-label="Songs"
            title="Songs"
          >
            <IconMusic size={17} /> <span className="action-label">Songs</span>
          </button>
          <button
            type="button"
            onClick={() => setShowScanner(true)}
            aria-label="Scan QR code"
            title="Scan QR"
          >
            <IconQr size={17} /> <span className="action-label">Scan</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/tv')}
            aria-label="Stage view"
            title="Stage"
          >
            <IconMonitor size={17} /> <span className="action-label">Stage</span>
          </button>
        </div>
      </header>

      {role === 'host' && state.current && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ width: '100%', aspectRatio: '16 / 9', background: '#000' }}>
            {renderStage()}
          </div>
          {embedBlocked && (
            <div className="embed-warn" style={{ margin: '0.5rem' }}>
              <span>Owner blocked embedding this video. Try another karaoke version.</span>
              <button type="button" className="primary" onClick={() => handleCmd('skip')}>
                Skip
              </button>
            </div>
          )}
        </div>
      )}

      <div className="quick-strip">
        <label className="singer-pill" htmlFor="st-singer">
          <IconMic size={15} />
          <input
            id="st-singer"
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
          <button type="button" className={reactionCooldown ? 'reaction-cooldown' : ''} disabled={reactionCooldown} aria-label="Applause" onClick={() => sendReaction('clap')}><IconClap size={16} /></button>
          <button type="button" className={reactionCooldown ? 'reaction-cooldown' : ''} disabled={reactionCooldown} aria-label="Love" onClick={() => sendReaction('heart')}><IconHeart size={16} /></button>
          <button type="button" className={reactionCooldown ? 'reaction-cooldown' : ''} disabled={reactionCooldown} aria-label="Fire" onClick={() => sendReaction('fire')}><IconFlame size={16} /></button>
          <button type="button" className={reactionCooldown ? 'reaction-cooldown' : ''} disabled={reactionCooldown} aria-label="Encore" onClick={() => sendReaction('encore')}><IconMic size={16} /></button>
        </div>
      </div>

      <nav className="tab-bar">
        <button type="button" className={tab === 'search' ? 'active' : ''} onClick={() => setTab('search')}>
          Home
        </button>
        <button type="button" className={tab === 'queue' ? 'active' : ''} onClick={() => setTab('queue')}>
          Queue ({state.queue.length})
        </button>
        <button type="button" className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>
          Insights
        </button>
        <button type="button" className={tab === 'host' ? 'active' : ''} onClick={() => setTab('host')}>
          Host
        </button>
      </nav>

      {tab === 'search' && (
        <StandaloneSearch
          canPickLocalFiles={role === 'host'}
          profile={profile}
          onProfileUpdated={setProfile}
          onToggleFavorite={handleToggleFavorite}
          onAddYouTube={handleAddYouTube}
          onAddLocalFiles={handleAddLocalFiles}
        />
      )}

      {tab === 'queue' && (
        <QueueList
          items={state.queue.map(toQueueItem)}
          currentClientId="browser"
          canManageAll
          onRemove={handleRemove}
          onMove={handleMove}
        />
      )}

      {tab === 'history' && (
        <UserInsightsPanel
          profile={profile}
          onPreview={setInsightPreview}
          onReserve={(r) => handleAddYouTube(r.videoId, r.title, r.channel, false, r.thumbnailUrl, r.durationSec)}
          onToggleFavorite={handleToggleFavorite}
          onQuickSearch={() => setTab('search')}
          onClear={() => setProfile(clearUserProfile())}
        />
      )}

      {tab === 'host' && (
        <div className="card">
          <div className="admin-row">
            <strong>Room Code: {state.roomCode}</strong>
            <span className="pill-badge ok">{peerStatus}</span>
          </div>
          {qrSvg && (
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <div style={{ background: '#fff', padding: '0.6rem', borderRadius: 10, width: 180, height: 180 }} dangerouslySetInnerHTML={{ __html: qrSvg }} />
            </div>
          )}
          <div className="search-controls">
            <input
              type="text"
              placeholder="Enter 5-char room code"
              maxLength={6}
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
            />
            <button
              type="button"
              className="primary"
              disabled={joinCodeInput.trim().length < 4}
              onClick={() => joinRoomByCode(joinCodeInput)}
            >
              Join
            </button>
          </div>
          <button type="button" className="tonal" onClick={() => setShowScanner(true)}>
            <IconQr size={16} /> Scan QR Code
          </button>
          {role === 'none' && (
            <button type="button" className="primary" onClick={() => setShowOnboarding(true)}>
              Host or Join a Room
            </button>
          )}
          {role === 'remote' && (
            <button
              type="button"
              onClick={() => {
                setState(createInitialStandaloneState(generateRoomCode()));
                setRole('host');
                setPeerConnected(true);
              }}
            >
              <IconUsers size={15} /> Switch to Host
            </button>
          )}
          {role !== 'none' && (
            <button type="button" className="danger" onClick={handleLeaveRoom}>
              Leave Room
            </button>
          )}
          <div className="admin-row">
            <strong>Color Theme (Material You)</strong>
          </div>
          <div className="theme-swatches">
            {MATERIAL_THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`swatch-btn ${theme === t.id ? 'active' : ''}`}
                onClick={() => {
                  setTheme(t.id);
                  applyTheme(t.id);
                }}
              >
                <span className="swatch-dot" style={{ background: t.dot }} />
                {t.label}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setShowOnboarding(true)}>
            View First-Time Guide
          </button>
          <button
            type="button"
            onClick={() => {
              setSupportAutoPrompt(false);
              setShowSupport(true);
            }}
          >
            About &amp; Support (Buy Me a Coffee / Star)
          </button>
          <div className="hint-box">
            Want full LAN USB/MicroSD playback &amp; live FFmpeg pitch shifting on TV98 or PC?
            <div style={{ marginTop: '0.5rem' }}>
              <a href="https://github.com/kurixutian/himig-karaoke/releases/latest" target="_blank" rel="noreferrer" style={{ textDecoration: 'none' }}>
                <button type="button" style={{ width: '100%' }}>Download Android APK (GitHub Releases)</button>
              </a>
            </div>
          </div>
        </div>
      )}

      <div className="playback-bar">
        <div className="playback-inner">
          <div className="playback-row">
            <div className="now-thumb">
              {state.current?.thumbnailUrl ? (
                <img src={state.current.thumbnailUrl} alt="" />
              ) : state.current?.videoId ? (
                <img src={`https://i.ytimg.com/vi/${state.current.videoId}/hqdefault.jpg`} alt="" />
              ) : (
                <IconMusic size={14} />
              )}
            </div>
            <div className="track-meta">
              <div className="track-title" style={{ WebkitLineClamp: 1 }}>
                {state.current ? state.current.title : 'Ready to sing'}
              </div>
              <div className="track-sub tabular">
                {state.current ? state.current.singerName : `Room ${state.roomCode}`}
              </div>
            </div>
            <div className="track-actions">
              <button
                type="button"
                className={`icon-btn ${showTune ? 'tonal' : ''}`}
                aria-label="Tempo and pitch"
                title="Tempo & Pitch"
                onClick={() => setShowTune((v) => !v)}
              >
                <IconSliders size={16} />
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={!state.current}
                aria-label="Restart"
                onClick={() => handleCmd('restart')}
              >
                <IconRestart size={16} />
              </button>
              <button
                type="button"
                className="primary"
                disabled={!state.current}
                style={{ height: 38, padding: '0 0.95rem', fontSize: '0.84rem' }}
                onClick={() => handleCmd('skip')}
              >
                <IconSkip size={15} /> Next
              </button>
            </div>
          </div>
          {showTune && (
            <div className="tune-drawer">
              <div className="tune-row">
                <span>Tempo</span>
                <div className="track-actions">
                  {[0.75, 1, 1.25].map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`chip ${state.tempo === t ? 'active' : ''}`}
                      onClick={() => handleTempo(t)}
                    >
                      {t}×
                    </button>
                  ))}
                </div>
              </div>
              <div className="tune-row">
                <span>Key / Pitch</span>
                {state.current?.source === 'local' ? (
                  <div className="track-actions">
                    <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => setLocalPitch((p) => Math.max(-6, p - 1))}>−</button>
                    <span className="pill-badge tabular">{localPitch > 0 ? `+${localPitch}` : localPitch}</span>
                    <button type="button" className="icon-btn" style={{ width: 30, height: 30 }} onClick={() => setLocalPitch((p) => Math.min(6, p + 1))}>+</button>
                  </div>
                ) : (
                  <span style={{ color: 'var(--muted)', fontSize: '0.73rem' }}>
                    Local file / Node / APK only
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {reactions.length > 0 && (
        <div className="tv-reaction-stack" aria-live="polite">
          {reactions.map((r) => (
            <div key={r.id} className="meet-reaction-bubble">
              <ReactionGlyph kind={r.kind} size={16} />
              <span>{r.singerName}</span>
            </div>
          ))}
        </div>
      )}
      {actionToast && (
        <div className="toast-banner info" role="status" aria-live="polite">
          <div>{actionToast}</div>
        </div>
      )}
      {showOnboarding && (
        <OnboardingSheet
          initialName={singerName}
          initialStep={onboardInitialStep}
          requireChoice={role === 'none'}
          theme={theme}
          onThemeChange={(t) => {
            setTheme(t);
            applyTheme(t);
          }}
          onFinish={handleOnboardingFinish}
        />
      )}
      <QrScannerSheet
        open={showScanner}
        onClose={() => setShowScanner(false)}
        onScanned={joinRoomByCode}
      />
      <SongSidebar
        open={showSidebar}
        onClose={() => setShowSidebar(false)}
        canPickLocalFiles={role === 'host'}
        profile={profile}
        onProfileUpdated={setProfile}
        onToggleFavorite={handleToggleFavorite}
        onPreview={setInsightPreview}
        onAddYouTube={handleAddYouTube}
        onAddLocalFiles={handleAddLocalFiles}
        queueItems={state.queue.map(toQueueItem)}
        onRemoveQueueItem={handleRemove}
        onMoveQueueItem={handleMove}
      />
      <SongPreviewSheet
        track={insightPreview}
        canPlayNext
        isFavorite={insightPreview ? isUserFavorite(profile, insightPreview.videoId) : false}
        onToggleFavorite={handleToggleFavorite}
        onClose={() => setInsightPreview(null)}
        onReserve={(r, playNext) =>
          handleAddYouTube(r.videoId, r.title, r.channel, playNext, r.thumbnailUrl, r.durationSec)
        }
      />
      <SupportAboutSheet
        open={showSupport}
        isAutoPrompt={supportAutoPrompt}
        onClose={() => setShowSupport(false)}
        onMuteAutoPrompt={() => {
          try {
            localStorage.setItem(SUPPORT_MUTED_KEY, '1');
          } catch {
            // ignore storage errors
          }
          setShowSupport(false);
        }}
      />
    </div>
  );
}
