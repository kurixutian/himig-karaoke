import { useEffect, useRef } from 'react';
import type { PlaybackState } from '@himig-karaoke/shared';
import { appendAuthToken } from '../lib/format';

interface VideoStageProps {
  playback: PlaybackState;
  sessionToken: string;
  isActivePlayer: boolean;
  onHeartbeat: (posSec: number, durSec: number, isPlaying: boolean) => void;
  onEnded: (itemId: string) => void;
  onError: (itemId: string, reason: string) => void;
}

export function VideoStage({
  playback,
  sessionToken,
  isActivePlayer,
  onHeartbeat,
  onEnded,
  onError,
}: VideoStageProps) {
  const mediaRef = useRef<HTMLVideoElement | null>(null);
  const lastReportedNonceRef = useRef<number>(-1);
  const item = playback.currentItem;
  const src = isActivePlayer ? appendAuthToken(playback.mediaUrl, sessionToken) : null;

  useEffect(() => {
    const el = mediaRef.current;
    if (!el || !isActivePlayer) return;
    el.volume = Math.max(0, Math.min(1, playback.volume));
  }, [playback.volume, isActivePlayer]);

  useEffect(() => {
    const el = mediaRef.current;
    if (!el || !isActivePlayer) return;
    el.playbackRate = playback.tempo || 1;
  }, [playback.tempo, isActivePlayer, src]);

  useEffect(() => {
    const el = mediaRef.current;
    if (!el || !isActivePlayer || !src) return;
    if (playback.isPlaying) {
      el.play().catch(() => {
        // Browser autoplay policy may pause until user interacts.
      });
    } else {
      el.pause();
    }
  }, [playback.isPlaying, isActivePlayer, src]);

  useEffect(() => {
    const el = mediaRef.current;
    if (!el || !isActivePlayer || !src) return;
    if (Math.abs(el.currentTime - playback.positionSec) > 2.2) {
      try {
        el.currentTime = playback.positionSec;
      } catch {
        // ignore seek before metadata
      }
    }
  }, [playback.streamNonce, isActivePlayer, src, playback.positionSec]);

  useEffect(() => {
    if (!isActivePlayer || !item) return;
    const timer = window.setInterval(() => {
      const el = mediaRef.current;
      if (!el) return;
      onHeartbeat(el.currentTime || 0, Number.isFinite(el.duration) ? el.duration : 0, !el.paused);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [isActivePlayer, item, onHeartbeat]);

  if (!item || !src) return null;

  const handleLoadedMetadata = () => {
    const el = mediaRef.current;
    if (!el) return;
    el.volume = Math.max(0, Math.min(1, playback.volume));
    el.playbackRate = playback.tempo || 1;
    if (playback.positionSec > 1) {
      try {
        el.currentTime = playback.positionSec;
      } catch {
        // ignore
      }
    }
    if (playback.isPlaying) {
      el.play().catch(() => undefined);
    }
  };

  const handleError = () => {
    if (lastReportedNonceRef.current === playback.streamNonce) return;
    lastReportedNonceRef.current = playback.streamNonce;
    onError(item.itemId, 'HTML5 video playback failed');
  };

  return (
    <video
      key={`${item.itemId}-${playback.streamNonce}`}
      ref={mediaRef}
      src={src}
      playsInline
      autoPlay={playback.isPlaying}
      preload="auto"
      onLoadedMetadata={handleLoadedMetadata}
      onEnded={() => onEnded(item.itemId)}
      onError={handleError}
    />
  );
}
