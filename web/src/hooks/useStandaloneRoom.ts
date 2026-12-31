import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactionEvent, ReactionKind } from '@himig-karaoke/shared';
import type { AddYouTubeInput, KaraokeCommand, KaraokeTransport } from '../adapters/karaokeTransport';
import { addTrackToHostState, advanceHostState, applyHostIncomingMessage, checkReserveAllowed } from '../lib/hostRoomActions';
import { renderQrDataUrl } from '../lib/qr';
import { getOfflineBlob } from '../lib/offlineMediaCache';
import {
  buildStaticQrUrl, canPeerTogglePartyMode,
  createInitialStandaloneState, generateRoomCode, makeReaction, randomId,
  sanitizeStateForBroadcast, toQueueItem, type P2PMessage, type StandaloneState,
} from '../lib/webKaraoke';
import { interpolateStandaloneProgress } from '../lib/webKaraoke';
import { normalizeStandaloneState } from '../lib/p2pPeers';
import { saveLastRoomCode } from '../lib/storage';
import { useLocalBlobs } from './useLocalBlobs';
import { useStandalonePeers } from './useStandalonePeers';
import { allowReaction, capVisibleReactions, findNewlyReservedTracks, formatReserveToast, GUEST_REACTION_COOLDOWN_MS, isCurrentTrackForGuest, isNextTrackForGuest, REACTION_DISPLAY_DURATION_MS } from '../lib/roomNotifications';
import { loadUserIdentity } from '../lib/userIdentity';

export type StandaloneRole = 'none' | 'host' | 'remote';

function resolveInitialSession(queryCode: string | null): {
  role: StandaloneRole;
  state: StandaloneState;
} {
  if (queryCode) return { role: 'remote', state: createInitialStandaloneState(queryCode) };
  return { role: 'none', state: createInitialStandaloneState(generateRoomCode()) };
}

function replaceUrlPath(basePrefix: string, targetPath: string): void {
  if (typeof window === 'undefined') return;
  const cleanBase = basePrefix.replace(/\/+$/, '');
  let full = `${cleanBase}${targetPath}`;
  if (
    new URLSearchParams(window.location.search).get('mode') === 'browser' &&
    !/[?&]mode=browser(?:&|$)/.test(full)
  ) {
    full = `${full}${full.includes('?') ? '&' : '?'}mode=browser`;
  }
  try {
    window.history.replaceState({}, '', full);
  } catch {
    // ignore history errors
  }
}

export function useStandaloneRoom(params: {
  basePrefix: string;
  singerName: string;
  onSongAdded: (input: AddYouTubeInput) => void;
  onNeedRoom: () => void;
  onTrackSkipped?: (itemId: string) => void;
  onResetTracker?: () => void;
}) {
  const { basePrefix, singerName, onSongAdded, onNeedRoom, onTrackSkipped, onResetTracker } = params;
  const queryCode = useMemo(() => new URLSearchParams(window.location.search).get('code')?.trim().toUpperCase() || null, []);
  const initial = useMemo(() => resolveInitialSession(queryCode), [queryCode]);

  const [role, setRole] = useState<StandaloneRole>(initial.role);
  const [state, setState] = useState<StandaloneState>(initial.state);
  const [connectAttempt, setConnectAttempt] = useState(0);
  const [peerId, setPeerId] = useState<string>('remote');
  const [peerStatus, setPeerStatus] = useState(initial.role === 'none' ? 'Not in a room' : 'Connecting...');
  const [peerConnected, setPeerConnected] = useState(false);
  const [actionToast, setActionToast] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<Array<{ id: string; message: string; kind?: 'info' | 'reserve'; actor?: string; title?: string; meta?: string }>>([]);
  const [turnAlert, setTurnAlert] = useState<{ kind: 'next' | 'now'; title: string } | null>(null);
  const [reactions, setReactions] = useState<ReactionEvent[]>([]);
  const [reactionCooldown, setReactionCooldown] = useState(false);
  const [availableRates, setAvailableRates] = useState<number[]>([0.75, 1, 1.25]);
  const [qrDataUrl, setQrDataUrl] = useState('');

  const stateRef = useRef(state);
  stateRef.current = state;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastPeerReactionRef = useRef<Map<string, number>>(new Map());
  const lastEmojiSentAtRef = useRef(0);
  const syncedRemoteRoomRef = useRef<string | null>(null);
  const peerIdRef = useRef(peerId);
  peerIdRef.current = peerId;
  const turnAlertTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  const dismissTurnAlert = useCallback(() => {
    if (turnAlertTimerRef.current !== null) {
      clearTimeout(turnAlertTimerRef.current);
      turnAlertTimerRef.current = null;
    }
    setTurnAlert(null);
  }, []);

  const showTurnAlert = useCallback((kind: 'next' | 'now', title: string) => {
    if (turnAlertTimerRef.current !== null) clearTimeout(turnAlertTimerRef.current);
    setTurnAlert({ kind, title });
    turnAlertTimerRef.current = setTimeout(() => {
      turnAlertTimerRef.current = null;
      setTurnAlert(null);
    }, kind === 'now' ? 8000 : 6000);
  }, []);

  useEffect(() => () => {
    if (turnAlertTimerRef.current !== null) clearTimeout(turnAlertTimerRef.current);
  }, []);
  const blobs = useLocalBlobs();

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => { timersRef.current.delete(id); fn(); }, ms);
    timersRef.current.add(id);
  }, []);

  useEffect(() => () => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current.clear();
  }, []);

  const flashToast = useCallback((msg: string) => {
    const id = randomId('toast');
    setNotifications((prev) => [...prev, { id, message: msg, kind: 'info' as const }].slice(-3));
    schedule(() => setNotifications((prev) => prev.filter((item) => item.id !== id)), 3600);
    setActionToast(msg);
    schedule(() => setActionToast((cur) => (cur === msg ? null : cur)), 3200);
  }, [schedule]);

  const flashReserveToast = useCallback((actor: string, title: string, meta?: string) => {
    const n = formatReserveToast(actor, title);
    const id = randomId('toast');
    setNotifications((prev) => [...prev, { id, message: n.message, kind: 'reserve' as const, actor: n.actor, title: n.title, meta }].slice(-3));
    schedule(() => setNotifications((prev) => prev.filter((item) => item.id !== id)), 4200);
    setActionToast(n.message);
    schedule(() => setActionToast((cur) => (cur === n.message ? null : cur)), 3600);
  }, [schedule]);

  const showReaction = useCallback((r: ReactionEvent) => {
    setReactions((prev) => capVisibleReactions([...prev, r]));
    schedule(() => setReactions((prev) => prev.filter((x) => x.id !== r.id)), REACTION_DISPLAY_DURATION_MS);
  }, [schedule]);

  const onStatus = useCallback((ok: boolean, status: string) => {
    setPeerConnected(ok);
    setPeerStatus(status);
  }, []);

  const peersRef = useRef<{
    broadcast: (msg: P2PMessage) => void;
    sendTo: (id: string, msg: P2PMessage) => void;
    sendRemote: (msg: P2PMessage) => boolean;
    stopAll: () => void;
  }>({ broadcast: () => undefined, sendTo: () => false, sendRemote: () => false, stopAll: () => undefined });

  const broadcastState = useCallback((next: StandaloneState) => {
    peersRef.current.broadcast({ type: 'state', state: sanitizeStateForBroadcast(next) });
  }, []);

  const updateHostState = useCallback((updater: (prev: StandaloneState) => StandaloneState) => {
    const next = updater(stateRef.current);
    stateRef.current = next;
    setState(next);
    broadcastState(next);
  }, [broadcastState]);

  const onPeerOpen = useCallback((_joinedPeerId: string) => {
    flashToast('A guest joined the room.');
  }, [flashToast]);

  const handleIncomingHostMsg = useCallback((msg: P2PMessage, senderPeerId = 'host') => {
    const prevCurrentId = stateRef.current.current?.id;
    const res = applyHostIncomingMessage(stateRef.current, msg, senderPeerId, lastPeerReactionRef.current);
    if (res.deniedReason) {
      if (senderPeerId === 'host') flashToast(res.deniedReason);
      else peersRef.current.sendTo(senderPeerId, { type: 'notice', message: res.deniedReason });
      return;
    }
    if (msg.type === 'cmd' && msg.command === 'skip' && prevCurrentId) {
      onTrackSkipped?.(prevCurrentId);
    }
    if (res.revokedUrl) blobs.revoke(res.revokedUrl);
    if (res.restartVideo && videoRef.current) videoRef.current.currentTime = 0;
    if (res.broadcastReaction) {
      showReaction(res.broadcastReaction);
      peersRef.current.broadcast({ type: 'reaction', reaction: res.broadcastReaction });
    }
    if (msg.type === 'add_yt' && res.nextState) flashReserveToast(msg.singerName, msg.title);
    if (res.nextState) { stateRef.current = res.nextState; setState(res.nextState); broadcastState(res.nextState); }
  }, [blobs, broadcastState, flashReserveToast, flashToast, onTrackSkipped, showReaction]);

  const onRemoteProgress = useCallback((positionSec: number, durationSec: number, isPlaying: boolean) => {
    setState((prev) => ({ ...prev, positionSec, durationSec: durationSec > 0 ? durationSec : prev.durationSec, isPlaying, progressUpdatedAt: Date.now() }));
  }, []);

  useEffect(() => {
    if (role !== 'remote' || !state.isPlaying || !state.progressUpdatedAt) return;
    const id = window.setInterval(() => {
      setState((prev) => prev.isPlaying && prev.progressUpdatedAt
        ? { ...prev, positionSec: interpolateStandaloneProgress(prev), progressUpdatedAt: Date.now() }
        : prev);
    }, 1000);
    return () => window.clearInterval(id);
  }, [role, state.isPlaying, state.progressUpdatedAt]);

  const reportProgress = useCallback((positionSec: number, durationSec: number, isPlaying: boolean) => {
    const prev = stateRef.current;
    const drifted = Math.abs((prev.positionSec ?? 0) - positionSec) > 2;
    const changed = prev.isPlaying !== isPlaying || drifted;
    const nextDuration = durationSec > 0 ? durationSec : prev.durationSec;
    const progressUpdatedAt = changed ? Date.now() : prev.progressUpdatedAt;
    const next = { ...prev, positionSec, durationSec: nextDuration, isPlaying, ...(changed ? { progressUpdatedAt } : {}) };
    stateRef.current = next;
    setState((cur) => {
      if (Math.abs((cur.positionSec ?? 0) - positionSec) < 0.4 && Math.abs((cur.durationSec ?? 0) - durationSec) < 0.4 && cur.isPlaying === isPlaying) {
        return cur;
      }
      return next;
    });
    if (role === 'host' && changed) {
      hostPeerRef.current?.broadcastClock({
        positionSec,
        durationSec: nextDuration ?? 0,
        isPlaying,
        progressUpdatedAt: progressUpdatedAt ?? Date.now(),
      });
    }
  }, [role]);

  const setHostPlaying = useCallback((playing: boolean) => {
    setState((prev) => {
      if (prev.isPlaying === playing) return prev;
      const next = { ...prev, isPlaying: playing, progressUpdatedAt: Date.now() };
      stateRef.current = next;
      broadcastState(next);
      return next;
    });
  }, [broadcastState]);

  const handleGuestsChange = useCallback((guests: NonNullable<StandaloneState['guests']>) => {
    updateHostState((prev) => ({ ...prev, guests, connectedPeers: guests.length }));
  }, [updateHostState]);

  const { hostPeerRef, remotePeerRef } = useStandalonePeers({
    role, state, singerName, avatarId: loadUserIdentity().avatarId, connectAttempt, onHostMessage: handleIncomingHostMsg, onPeerOpen, onGuestsChange: handleGuestsChange, onUpdateHostState: updateHostState,
    onRemoteState: (next) => {
      const normalized = normalizeStandaloneState(next, stateRef.current.roomCode);
      const prev = stateRef.current;
      if (syncedRemoteRoomRef.current === normalized.roomCode) {
        const activeUid = peerIdRef.current;
        const prevTracks = [prev.current, ...prev.queue].filter((t): t is NonNullable<typeof t> => Boolean(t));
        const nextTracks = [normalized.current, ...normalized.queue].filter((t): t is NonNullable<typeof t> => Boolean(t));
        findNewlyReservedTracks(prevTracks, nextTracks).slice(-2).forEach((item) => flashReserveToast(item.actor, item.title));
        if (isCurrentTrackForGuest(prev.current, normalized.current, activeUid) && normalized.current) {
          showTurnAlert('now', normalized.current.title);
        } else if (isNextTrackForGuest(prev.queue, normalized.queue, activeUid) && normalized.queue[0]) {
          showTurnAlert('next', normalized.queue[0].title);
        }
      } else {
        syncedRemoteRoomRef.current = normalized.roomCode;
      }
      stateRef.current = normalized;
      setState(normalized);
    }, onRemoteProgress, onReaction: showReaction, onPeerId: setPeerId, onStatus, onToast: flashToast,
  });

  peersRef.current = {
    broadcast: (msg) => hostPeerRef.current?.broadcast(msg),
    sendTo: (id, msg) => { hostPeerRef.current?.sendTo(id, msg); },
    sendRemote: (msg) => remotePeerRef.current?.send(msg) ?? false,
    stopAll: () => { hostPeerRef.current?.stop(); hostPeerRef.current = null; remotePeerRef.current?.stop(); remotePeerRef.current = null; },
  };

  const qrUrl = useMemo(() => buildStaticQrUrl(basePrefix, state.roomCode), [basePrefix, state.roomCode]);
  useEffect(() => { renderQrDataUrl(qrUrl).then(setQrDataUrl).catch(() => undefined); }, [qrUrl]);

  const currentClientId = role === 'host' ? 'host' : peerId;
  const canManageAll = role === 'host' || state.partyMode;

  const addYouTube = useCallback((input: AddYouTubeInput): boolean => {
    if (role === 'none') { onNeedRoom(); flashToast('Choose Host a room or Join a room first.'); return false; }
    const thumb = input.thumbnailUrl ?? `https://i.ytimg.com/vi/${input.videoId}/hqdefault.jpg`;
    if (role === 'remote') {
      const sent = peersRef.current.sendRemote({ type: 'add_yt', videoId: input.videoId, title: input.title, subtitle: input.channel, singerName, avatarId: loadUserIdentity().avatarId, thumbnailUrl: thumb, durationSec: input.durationSec ?? null, playNext: input.playNext });
      if (!sent) flashToast('Not connected to TV room yet.');
      else onSongAdded({ ...input, thumbnailUrl: thumb });
      return sent;
    }
    const denied = checkReserveAllowed(stateRef.current, input.videoId, input.title, 'host');
    if (denied) { flashToast(denied); return false; }
    onSongAdded({ ...input, thumbnailUrl: thumb });
    const pos = !stateRef.current.current ? 0 : input.playNext ? 1 : stateRef.current.queue.length + 1;
    updateHostState((prev) => addTrackToHostState(prev, { id: randomId('q'), source: 'youtube', title: input.title, subtitle: input.channel, singerName, ownerClientId: 'host', reservedByUid: 'host', reservedByName: singerName, reservedByAvatar: loadUserIdentity().avatarId, videoId: input.videoId, thumbnailUrl: thumb, isVideo: true, durationSec: input.durationSec ?? null, addedAt: Date.now() }, input.playNext));
    flashReserveToast(singerName, input.title, pos === 0 ? 'Now playing' : `Queue #${pos}`);
    return true;
  }, [role, singerName, onNeedRoom, onSongAdded, flashReserveToast, flashToast, updateHostState]);

  const addLocalFiles = useCallback((files: FileList) => {
    Array.from(files).forEach((file) => {
      const localKey = `loc_${file.name.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 48)}_${file.size}`;
      const objectUrl = blobs.create(file, localKey);
      const title = file.name.replace(/\.[^.]+$/, '');
      updateHostState((prev) => addTrackToHostState(prev, { id: localKey, source: 'local', title, subtitle: 'Local File', singerName, ownerClientId: 'host', objectUrl, localCacheKey: localKey, isVideo: file.type.startsWith('video/') || /\.(mp4|mkv|webm)$/i.test(file.name), durationSec: null, addedAt: Date.now() }));
      flashReserveToast(singerName, title);
    });
  }, [blobs, singerName, flashReserveToast, updateHostState]);

  const addCachedLocalTrack = useCallback(async (track: { id: string; title: string; localCacheKey: string }) => {
    const rec = await getOfflineBlob(track.localCacheKey);
    if (!rec) { flashToast('Offline file not found on this device.'); return false; }
    const objectUrl = blobs.create(rec.blob, track.localCacheKey);
    const isVideo = rec.mimeType.startsWith('video/') || /\.(mp4|mkv|webm)$/i.test(rec.title);
    updateHostState((prev) => addTrackToHostState(prev, { id: randomId('loc'), source: 'local', title: track.title, subtitle: 'Offline Cache', singerName, ownerClientId: 'host', objectUrl, localCacheKey: track.localCacheKey, isVideo, durationSec: null, addedAt: Date.now() }));
    flashReserveToast(singerName, track.title, 'Offline');
    return true;
  }, [blobs, singerName, updateHostState, flashReserveToast, flashToast]);

  const removeQueueItem = useCallback(async (id: string) => {
    if (role === 'remote') { peersRef.current.sendRemote({ type: 'remove', id }); return; }
    handleIncomingHostMsg({ type: 'remove', id }, 'host');
  }, [role, handleIncomingHostMsg]);

  const moveQueueItem = useCallback(async (id: string, dir: -1 | 1) => {
    if (role === 'remote') { peersRef.current.sendRemote({ type: 'move', id, dir }); return; }
    handleIncomingHostMsg({ type: 'move', id, dir }, 'host');
  }, [role, handleIncomingHostMsg]);

  const moveQueueItemToTop = useCallback(async (id: string) => {
    if (role === 'remote') { peersRef.current.sendRemote({ type: 'move_top', id }); return; }
    handleIncomingHostMsg({ type: 'move_top', id }, 'host');
  }, [role, handleIncomingHostMsg]);

  const clearQueue = useCallback(() => {
    if (role !== 'host') return;
    handleIncomingHostMsg({ type: 'clear_queue' }, 'host');
    flashToast('Queue cleared.');
  }, [role, handleIncomingHostMsg, flashToast]);

  const shuffleQueue = useCallback(() => {
    if (role === 'remote') { peersRef.current.sendRemote({ type: 'shuffle_queue' }); return; }
    handleIncomingHostMsg({ type: 'shuffle_queue' }, 'host');
    flashToast('Queue shuffled.');
  }, [role, handleIncomingHostMsg, flashToast]);

  const setRoomLocked = useCallback((locked: boolean) => {
    if (role !== 'host') return;
    updateHostState((prev) => ({ ...prev, roomLocked: locked }));
    flashToast(locked ? 'Room locked.' : 'Room unlocked.');
  }, [role, updateHostState, flashToast]);

  const kickGuest = useCallback((guestUid: string) => {
    if (role !== 'host') return;
    hostPeerRef.current?.kickGuest(guestUid);
    flashToast('Guest removed from room.');
  }, [role, flashToast]);

  const seekTo = useCallback((positionSec: number) => {
    if (role === 'remote') { peersRef.current.sendRemote({ type: 'cmd', command: 'seek', positionSec }); return; }
    handleIncomingHostMsg({ type: 'cmd', command: 'seek', positionSec }, 'host');
  }, [role, handleIncomingHostMsg]);

  const command = useCallback((cmd: KaraokeCommand) => {
    if (role === 'remote') { peersRef.current.sendRemote({ type: 'cmd', command: cmd }); return; }
    handleIncomingHostMsg({ type: 'cmd', command: cmd }, 'host');
  }, [role, handleIncomingHostMsg]);

  const setTempo = useCallback((tempo: number) => {
    if (role === 'remote') { peersRef.current.sendRemote({ type: 'cmd', command: 'tempo', tempo }); return; }
    updateHostState((prev) => ({ ...prev, tempo }));
  }, [role, updateHostState]);

  const setPartyMode = useCallback((enabled: boolean) => {
    if (!canPeerTogglePartyMode(currentClientId)) return;
    updateHostState((prev) => ({ ...prev, partyMode: enabled }));
  }, [currentClientId, updateHostState]);

  const setGovernance = useCallback((values: Partial<Pick<StandaloneState, 'maxSongsPerGuest' | 'maxGuests' | 'allowMultipleReserves' | 'autoPlayNext'>>) => {
    if (role !== 'host') return;
    updateHostState((prev) => ({ ...prev, ...values }));
  }, [role, updateHostState]);

  const sendReaction = useCallback((kind: ReactionKind) => {
    const now = Date.now();
    if (reactionCooldown || !allowReaction(lastEmojiSentAtRef.current, now)) return;
    lastEmojiSentAtRef.current = now;
    setReactionCooldown(true);
    schedule(() => setReactionCooldown(false), GUEST_REACTION_COOLDOWN_MS);
    if (role === 'remote') { if (!peersRef.current.sendRemote({ type: 'send_reaction', kind, singerName })) flashToast('Not connected to host room yet.'); return; }
    const r = makeReaction(kind, singerName);
    showReaction(r);
    peersRef.current.broadcast({ type: 'reaction', reaction: r });
  }, [reactionCooldown, role, singerName, schedule, flashToast, showReaction]);

  const hostNewRoom = useCallback(() => {
    blobs.revokeAll();
    const code = generateRoomCode();
    saveLastRoomCode(code);
    replaceUrlPath(basePrefix, '/tv');
    setState(createInitialStandaloneState(code));
    setRole('host');
    setPeerConnected(false);
    setPeerStatus('Connecting...');
  }, [basePrefix, blobs]);
  const joinRoomByCode = useCallback((code: string) => {
    const clean = code.trim().toUpperCase();
    if (clean.length < 4) return;
    saveLastRoomCode(clean);
    syncedRemoteRoomRef.current = null;
    dismissTurnAlert();
    blobs.revokeAll();
    replaceUrlPath(basePrefix, `/remote?code=${encodeURIComponent(clean)}`);
    setState(createInitialStandaloneState(clean));
    setPeerConnected(false);
    setPeerStatus('Connecting...');
    setRole('remote');
    setConnectAttempt((n) => n + 1);
    flashToast(`Joining room ${clean}...`);
  }, [basePrefix, blobs, flashToast]);
  const retryConnection = useCallback(() => {
    if (role !== 'remote') return;
    setPeerConnected(false);
    setPeerStatus('Connecting...');
    setConnectAttempt((n) => n + 1);
  }, [role]);
  const leaveRoom = useCallback(() => {
    peersRef.current.stopAll();
    syncedRemoteRoomRef.current = null;
    dismissTurnAlert();
    blobs.revokeAll();
    onResetTracker?.();
    replaceUrlPath(basePrefix, '/remote');
    setRole('none');
    setPeerConnected(false);
    setPeerStatus('Not in a room');
    setState(createInitialStandaloneState(generateRoomCode()));
  }, [basePrefix, blobs, onResetTracker]);
  const advanceEnded = useCallback(() => {
    const { nextState, revokedUrl } = advanceHostState(stateRef.current, false);
    if (revokedUrl) blobs.revoke(revokedUrl);
    stateRef.current = nextState; setState(nextState); broadcastState(nextState);
  }, [blobs, broadcastState]);

  const transport: KaraokeTransport = useMemo(() => ({
    capabilities: { canPickLocalFiles: role === 'host', canPitchShift: role === 'host', canTogglePartyMode: role === 'host', isStandaloneP2P: true },
    state: { roomCode: state.roomCode, connected: peerConnected, statusText: peerStatus, currentClientId, canManageAll, partyMode: state.partyMode, isPlaying: state.isPlaying, tempo: state.tempo, current: state.current ? toQueueItem(state.current) : null, queue: (state.queue ?? []).map(toQueueItem) },
    addYouTube, addLocalFiles, removeQueueItem, moveQueueItem, command, setTempo, sendReaction, setPartyMode,
  }), [role, state, peerConnected, peerStatus, currentClientId, canManageAll, addYouTube, addLocalFiles, removeQueueItem, moveQueueItem, command, setTempo, sendReaction, setPartyMode]);

  return {
    queryCode, role, state, currentClientId, canManageAll,
    peerStatus, peerConnected, actionToast, notifications, turnAlert, dismissTurnAlert, reactions, reactionCooldown, availableRates, setAvailableRates,
    qrDataUrl, qrUrl, videoRef, transport, hostNewRoom, joinRoomByCode, retryConnection, leaveRoom, advanceEnded,
    addYouTube, addLocalFiles, addCachedLocalTrack, getLocalBlobFile: blobs.getFile, removeQueueItem, moveQueueItem, moveQueueItemToTop, clearQueue, shuffleQueue, setRoomLocked, kickGuest, seekTo, command, setTempo, sendReaction, setPartyMode, setGovernance,
    reportProgress, setHostPlaying, flashToast,
  };
}
