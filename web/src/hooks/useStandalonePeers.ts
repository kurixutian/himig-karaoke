import { useEffect, useRef } from 'react';
import type { ReactionEvent } from '@himig-karaoke/shared';
import {
  BrowserHostPeer,
  BrowserRemotePeer,
  type P2PMessage,
  type RoomGuest,
  type StandaloneState,
} from '../lib/webKaraoke';
import type { StandaloneRole } from './useStandaloneRoom';

interface UseStandalonePeersParams {
  role: StandaloneRole;
  state: StandaloneState;
  singerName: string;
  avatarId?: string;
  connectAttempt: number;
  onHostMessage: (msg: P2PMessage, senderPeerId?: string) => void;
  onPeerOpen: (peerId: string) => void;
  onGuestsChange?: (guests: RoomGuest[]) => void;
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
  singerName,
  avatarId,
  connectAttempt,
  onHostMessage,
  onPeerOpen,
  onGuestsChange,
  onUpdateHostState,
  onRemoteState,
  onRemoteProgress,
  onReaction,
  onPeerId,
  onStatus,
  onToast,
}: UseStandalonePeersParams) {
  const hostPeerRef = useRef<BrowserHostPeer | null>(null);
  const peerCountRef = useRef(0);
  const remotePeerRef = useRef<BrowserRemotePeer | null>(null);
  const cbRef = useRef({
    onHostMessage,
    onPeerOpen,
    onGuestsChange,
    onUpdateHostState,
    onRemoteState,
    onRemoteProgress,
    onReaction,
    onPeerId,
    onStatus,
    onToast,
  });
  cbRef.current = {
    onHostMessage,
    onPeerOpen,
    onGuestsChange,
    onUpdateHostState,
    onRemoteState,
    onRemoteProgress,
    onReaction,
    onPeerId,
    onStatus,
    onToast,
  };
  const profileRef = useRef({ name: singerName, avatarId });
  profileRef.current = { name: singerName, avatarId };

  useEffect(() => {
    if (role !== 'host' || !state.roomCode) return;
    peerCountRef.current = 0;
    const peer = new BrowserHostPeer(
      state.roomCode,
      (msg, peerId) => cbRef.current.onHostMessage(msg, peerId),
      (count) => {
        if (count < peerCountRef.current) cbRef.current.onToast('A guest left the room.');
        peerCountRef.current = count;
        cbRef.current.onUpdateHostState((prev) => ({ ...prev, connectedPeers: count }));
      },
      (ok, status) => cbRef.current.onStatus(ok, status),
      (peerId) => cbRef.current.onPeerOpen(peerId),
      (guests) => cbRef.current.onGuestsChange?.(guests),
    );
    hostPeerRef.current = peer;
    peer.start();
    return () => {
      peerCountRef.current = 0;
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
      profileRef.current,
    );
    remotePeerRef.current = peer;
    peer.connect();
    return () => {
      peer.stop();
      remotePeerRef.current = null;
    };
  }, [role, state.roomCode, connectAttempt]);

  return { hostPeerRef, remotePeerRef };
}
