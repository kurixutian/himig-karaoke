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
  stateRef: { current: StandaloneState };
  onHostMessage: (msg: P2PMessage, senderPeerId?: string) => void;
  onUpdateHostState: (updater: (prev: StandaloneState) => StandaloneState) => void;
  onRemoteState: (next: StandaloneState) => void;
  onRemoteProgress?: (positionSec: number, durationSec: number, isPlaying: boolean) => void;
  onReaction: (reaction: ReactionEvent) => void;
  onPeerId: (id: string) => void;
  onStatus: (connected: boolean, status: string) => void;
  onToast: (msg: string) => void;
}

export function useStandalonePeers({
  role,
  state,
  stateRef,
  onHostMessage,
  onUpdateHostState,
  onRemoteState,
  onRemoteProgress,
  onReaction,
  onPeerId,
  onStatus,
  onToast,
}: UseStandalonePeersParams) {
  const hostPeerRef = useRef<BrowserHostPeer | null>(null);
  const remotePeerRef = useRef<BrowserRemotePeer | null>(null);

  useEffect(() => {
    if (role !== 'host') return;
    const peer = new BrowserHostPeer(
      stateRef.current.roomCode,
      onHostMessage,
      (count) => onUpdateHostState((prev) => ({ ...prev, connectedPeers: count })),
      (status) => onStatus(true, status),
      () => {
        const fresh = generateRoomCode();
        onUpdateHostState((prev) => ({ ...prev, roomCode: fresh }));
        onToast(`Previous code busy — moved to ${fresh}`);
      },
    );
    hostPeerRef.current = peer;
    peer.start();
    return () => {
      peer.stop();
      hostPeerRef.current = null;
    };
  }, [role, state.roomCode, stateRef, onHostMessage, onUpdateHostState, onStatus, onToast]);

  useEffect(() => {
    if (role !== 'remote' || !state.roomCode) return;
    const peer = new BrowserRemotePeer(
      state.roomCode,
      (msg) => {
        if (msg.type === 'state') onRemoteState(msg.state);
        else if (msg.type === 'progress') onRemoteProgress?.(msg.positionSec, msg.durationSec, msg.isPlaying);
        else if (msg.type === 'reaction') onReaction(msg.reaction);
        else if (msg.type === 'notice') onToast(msg.message);
      },
      onStatus,
      onPeerId,
    );
    remotePeerRef.current = peer;
    peer.connect();
    return () => {
      peer.stop();
      remotePeerRef.current = null;
    };
  }, [role, state.roomCode, onRemoteState, onRemoteProgress, onReaction, onStatus, onPeerId, onToast]);

  useEffect(() => {
    if (role === 'none') return;
    savePersistedRoom(role, state);
  }, [role, state]);

  return { hostPeerRef, remotePeerRef };
}
