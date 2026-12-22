import { useEffect, useRef } from 'react';
import type { ReactionEvent } from '@himig-karaoke/shared';
import { savePersistedRoom } from '../lib/roomPersistence';
import {
  BrowserHostPeer,
  BrowserRemotePeer,
  generateRoomCode,
  type P2PMessage,
  type StandaloneState,
} from '../lib/webKaraoke';
import type { StandaloneRole } from './useStandaloneRoom';

interface UseStandalonePeersParams {
  role: StandaloneRole;
  state: StandaloneState;
  connectAttempt: number;
  onHostMessage: (msg: P2PMessage, senderPeerId?: string) => void;
  onPeerOpen: (peerId: string) => void;
  onUpdateHostState: (updater: (prev: StandaloneState) => StandaloneState) => void;
  onRemoteState: (next: StandaloneState) => void;
  onRemoteProgress?: (positionSec: number, durationSec: number, isPlaying: boolean) => void;
  onReaction: (reaction: ReactionEvent) => void;
  onPeerId: (id: string) => void;
  onStatus: (connected: boolean, status: string) => void;
  onDiagnostic?: (summary: string) => void;
  onToast: (msg: string) => void;
}

export function useStandalonePeers({
  role,
  state,
  connectAttempt,
  onHostMessage,
  onPeerOpen,
  onUpdateHostState,
  onRemoteState,
  onRemoteProgress,
  onReaction,
  onPeerId,
  onStatus,
  onDiagnostic,
  onToast,
}: UseStandalonePeersParams) {
  const hostPeerRef = useRef<BrowserHostPeer | null>(null);
  const remotePeerRef = useRef<BrowserRemotePeer | null>(null);
  const cbRef = useRef({
    onHostMessage,
    onPeerOpen,
    onUpdateHostState,
    onRemoteState,
    onRemoteProgress,
    onReaction,
    onPeerId,
    onStatus,
    onDiagnostic,
    onToast,
  });
  cbRef.current = {
    onHostMessage,
    onPeerOpen,
    onUpdateHostState,
    onRemoteState,
    onRemoteProgress,
    onReaction,
    onPeerId,
    onStatus,
    onDiagnostic,
    onToast,
  };

  useEffect(() => {
    if (role !== 'host' || !state.roomCode) return;
    const peer = new BrowserHostPeer(
      state.roomCode,
      (msg, peerId) => cbRef.current.onHostMessage(msg, peerId),
      (count) => cbRef.current.onUpdateHostState((prev) => ({ ...prev, connectedPeers: count })),
      (ok, status) => cbRef.current.onStatus(ok, status),
      () => {
        const fresh = generateRoomCode();
        cbRef.current.onUpdateHostState((prev) => ({ ...prev, roomCode: fresh }));
        cbRef.current.onToast(`Previous code busy — moved to ${fresh}`);
      },
      (peerId) => cbRef.current.onPeerOpen(peerId),
      (summary) => cbRef.current.onDiagnostic?.(summary),
    );
    hostPeerRef.current = peer;
    peer.start();
    return () => {
      peer.stop();
      hostPeerRef.current = null;
    };
  }, [role, state.roomCode]);

  useEffect(() => {
    if (role !== 'remote' || !state.roomCode) return;
    const peer = new BrowserRemotePeer(
      state.roomCode,
      (msg) => {
        if (msg.type === 'state') cbRef.current.onRemoteState(msg.state);
        else if (msg.type === 'progress') cbRef.current.onRemoteProgress?.(msg.positionSec, msg.durationSec, msg.isPlaying);
        else if (msg.type === 'reaction') cbRef.current.onReaction(msg.reaction);
        else if (msg.type === 'notice') cbRef.current.onToast(msg.message);
      },
      (ok, status) => cbRef.current.onStatus(ok, status),
      (id) => cbRef.current.onPeerId(id),
      (summary) => cbRef.current.onDiagnostic?.(summary),
    );
    remotePeerRef.current = peer;
    peer.connect();
    return () => {
      peer.stop();
      remotePeerRef.current = null;
    };
  }, [role, state.roomCode, connectAttempt]);

  useEffect(() => {
    if (role === 'none') return;
    savePersistedRoom(role, state);
  }, [role, state]);

  return { hostPeerRef, remotePeerRef };
}
