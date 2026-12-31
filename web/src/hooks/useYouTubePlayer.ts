import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  YT_PLAYER_STATE,
  classifyYouTubeError,
  loadYouTubeIframeApi,
  type ClassifiedYouTubeError,
  type YtPlayerInstance,
} from '../lib/youtubeApi';
import { markVideoIdBlocked } from '../lib/webYoutube';

export interface UseYouTubePlayerOptions {
  containerRef: RefObject<HTMLDivElement | null>;
  videoId: string | null;
  trackKey?: string | null;
  active: boolean;
  retryKey?: number;
  initialTempo: number;
  initialVolume: number;
  initialMuted: boolean;
  initialPositionSec?: number;
  autoPlayOnLoad?: boolean;
  onEnded: () => void;
  onPlayingChange?: (playing: boolean) => void;
  onProgress?: (currentSec: number, durationSec: number, isPlaying: boolean) => void;
  onAvailableRates?: (rates: number[]) => void;
}

export interface YouTubePlayerController {
  isReady: boolean;
  isPlaying: boolean;
  isBuffering: boolean;
  needsUserTap: boolean;
  currentSec: number;
  durationSec: number;
  availableRates: number[];
  error: ClassifiedYouTubeError | null;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seekTo: (sec: number) => void;
  restart: () => void;
  setRate: (rate: number) => void;
  setVolume: (vol01: number) => void;
  setMuted: (muted: boolean) => void;
}

export function useYouTubePlayer({
  containerRef,
  videoId,
  trackKey,
  active,
  retryKey = 0,
  initialTempo,
  initialVolume,
  initialMuted,
  initialPositionSec = 0,
  autoPlayOnLoad = true,
  onEnded,
  onPlayingChange,
  onProgress,
  onAvailableRates,
}: UseYouTubePlayerOptions): YouTubePlayerController {
  const playerRef = useRef<YtPlayerInstance | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoplayCheckRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loadedTrackKeyRef = useRef<string | null>(null);
  const videoIdRef = useRef<string | null>(videoId);
  videoIdRef.current = videoId;
  const effectiveTrackKey = trackKey ?? videoId;
  const trackKeyRef = useRef<string | null>(effectiveTrackKey);
  trackKeyRef.current = effectiveTrackKey;

  const cbRef = useRef({ onEnded, onPlayingChange, onProgress, onAvailableRates });
  cbRef.current = { onEnded, onPlayingChange, onProgress, onAvailableRates };

  const initRef = useRef({ initialTempo, initialVolume, initialMuted, initialPositionSec, autoPlayOnLoad });
  initRef.current = { initialTempo, initialVolume, initialMuted, initialPositionSec, autoPlayOnLoad };

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [needsUserTap, setNeedsUserTap] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [durationSec, setDurationSec] = useState(0);
  const [availableRates, setAvailableRates] = useState<number[]>([0.75, 1, 1.25]);
  const [error, setError] = useState<ClassifiedYouTubeError | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const startPolling = useCallback(() => {
    stopPolling();
    pollRef.current = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      try {
        const cur = p.getCurrentTime();
        const dur = p.getDuration();
        const safeCur = Number.isFinite(cur) ? cur : 0;
        const safeDur = Number.isFinite(dur) ? dur : 0;
        setCurrentSec(safeCur);
        if (safeDur > 0) setDurationSec(safeDur);
        cbRef.current.onProgress?.(safeCur, safeDur, true);
      } catch {
        // ignore transient iframe teardown errors
      }
    }, 500);
  }, [stopPolling]);

  const scheduleAutoplayCheck = useCallback((target: YtPlayerInstance, isCancelled: () => boolean) => {
    if (autoplayCheckRef.current !== null) clearTimeout(autoplayCheckRef.current);
    autoplayCheckRef.current = setTimeout(() => {
      if (isCancelled()) return;
      try {
        const st = target.getPlayerState();
        if (st === YT_PLAYER_STATE.UNSTARTED || st === YT_PLAYER_STATE.CUED) {
          setNeedsUserTap(true);
          setIsBuffering(false);
          cbRef.current.onPlayingChange?.(false);
        }
      } catch {
        // ignore
      }
    }, 1200);
  }, []);

  // Keep a single warm YouTube iframe across consecutive YouTube tracks for fast song switching.
  useEffect(() => {
    const initialVideoId = videoIdRef.current;
    if (!active || !initialVideoId || !containerRef.current) return;
    let cancelled = false;
    setIsReady(false);
    setIsPlaying(false);
    setIsBuffering(true);
    setNeedsUserTap(false);
    setCurrentSec(0);
    setDurationSec(0);
    setError(null);
    loadedTrackKeyRef.current = trackKeyRef.current;

    const mountNode = document.createElement('div');
    mountNode.style.width = '100%';
    mountNode.style.height = '100%';
    const host = containerRef.current;
    host.innerHTML = '';
    host.appendChild(mountNode);

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) return;
        const latestVideoId = videoIdRef.current ?? initialVideoId;
        loadedTrackKeyRef.current = trackKeyRef.current;
        const player = new YT.Player(mountNode, {
          videoId: latestVideoId,
          width: '100%',
          height: '100%',
          playerVars: {
            autoplay: initRef.current.autoPlayOnLoad ? 1 : 0,
            controls: 0,
            iv_load_policy: 3,
            fs: 0,
            playsinline: 1,
            rel: 0,
            disablekb: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: ({ target }) => {
              if (cancelled) return;
              setIsReady(true);
              try {
                const rates = target.getAvailablePlaybackRates?.() ?? [0.75, 1, 1.25];
                setAvailableRates(rates);
                cbRef.current.onAvailableRates?.(rates);
                target.setPlaybackRate(initRef.current.initialTempo);
                target.setVolume(Math.round(Math.max(0, Math.min(1, initRef.current.initialVolume)) * 100));
                if (initRef.current.initialMuted) target.mute();
                else target.unMute();
                const curVid = videoIdRef.current;
                const startSeconds = initRef.current.initialPositionSec > 2 ? initRef.current.initialPositionSec : 0;
                const shouldAutoPlay = initRef.current.autoPlayOnLoad;
                if (curVid && curVid !== latestVideoId) {
                  loadedTrackKeyRef.current = trackKeyRef.current;
                  if (shouldAutoPlay) target.loadVideoById({ videoId: curVid, startSeconds });
                  else if (target.cueVideoById) target.cueVideoById({ videoId: curVid, startSeconds });
                  else { target.loadVideoById({ videoId: curVid, startSeconds }); target.pauseVideo(); }
                } else {
                  const dur = target.getDuration();
                  if (Number.isFinite(dur) && dur > 0) setDurationSec(dur);
                  if (startSeconds > 0) {
                    target.seekTo(startSeconds, true);
                    setCurrentSec(startSeconds);
                  }
                  if (shouldAutoPlay) target.playVideo();
                }
                if (!shouldAutoPlay) {
                  setNeedsUserTap(true);
                  setIsBuffering(false);
                  setIsPlaying(false);
                  cbRef.current.onPlayingChange?.(false);
                  return;
                }
              } catch {
                // ignore initial call issues
              }
              scheduleAutoplayCheck(target, () => cancelled);
            },
            onStateChange: ({ data }) => {
              if (cancelled) return;
              if (data === YT_PLAYER_STATE.PLAYING) {
                setNeedsUserTap(false);
                setIsBuffering(false);
                setIsPlaying(true);
                cbRef.current.onPlayingChange?.(true);
                startPolling();
              } else if (data === YT_PLAYER_STATE.BUFFERING) {
                setIsBuffering(true);
              } else if (data === YT_PLAYER_STATE.PAUSED) {
                setIsBuffering(false);
                setIsPlaying(false);
                stopPolling();
                cbRef.current.onPlayingChange?.(false);
                try {
                  cbRef.current.onProgress?.(player.getCurrentTime() || 0, player.getDuration() || 0, false);
                } catch {
                  // ignore
                }
              } else if (data === YT_PLAYER_STATE.ENDED) {
                setIsBuffering(false);
                setIsPlaying(false);
                stopPolling();
                cbRef.current.onPlayingChange?.(false);
                cbRef.current.onEnded();
              }
            },
            onError: ({ data }) => {
              if (cancelled) return;
              stopPolling();
              setIsBuffering(false);
              setIsPlaying(false);
              setNeedsUserTap(false);
              const code = Number(data);
              const activeId = videoIdRef.current;
              if (activeId && (code === 100 || code === 101 || code === 150)) {
                markVideoIdBlocked(activeId);
              }
              setError(classifyYouTubeError(code));
            },
          },
        });
        playerRef.current = player;
      })
      .catch(() => {
        if (cancelled) return;
        setIsBuffering(false);
        setError(classifyYouTubeError(5));
      });

    return () => {
      cancelled = true;
      loadedTrackKeyRef.current = null;
      stopPolling();
      if (autoplayCheckRef.current !== null) {
        clearTimeout(autoplayCheckRef.current);
        autoplayCheckRef.current = null;
      }
      try {
        playerRef.current?.destroy();
      } catch {
        // ignore
      }
      playerRef.current = null;
      host.innerHTML = '';
    };
  }, [active, retryKey, containerRef, startPolling, stopPolling, scheduleAutoplayCheck]);

  // Switch videos in-place with loadVideoById to avoid slow iframe teardown/reload.
  useEffect(() => {
    if (!active || !isReady || !videoId || !playerRef.current) return;
    if (loadedTrackKeyRef.current === effectiveTrackKey) return;
    let cancelled = false;
    loadedTrackKeyRef.current = effectiveTrackKey;
    stopPolling();
    setError(null);
    setNeedsUserTap(false);
    setIsPlaying(false);
    setIsBuffering(true);
    setCurrentSec(0);
    setDurationSec(0);
    try {
      const startSeconds = initRef.current.initialPositionSec > 2 ? initRef.current.initialPositionSec : 0;
      const shouldAutoPlay = initRef.current.autoPlayOnLoad;
      playerRef.current.setPlaybackRate(initRef.current.initialTempo);
      if (shouldAutoPlay) {
        playerRef.current.loadVideoById({ videoId, startSeconds });
        scheduleAutoplayCheck(playerRef.current, () => cancelled);
      } else {
        if (playerRef.current.cueVideoById) {
          playerRef.current.cueVideoById({ videoId, startSeconds });
        } else {
          playerRef.current.loadVideoById({ videoId, startSeconds });
          playerRef.current.pauseVideo();
        }
        setNeedsUserTap(true);
        setIsBuffering(false);
        setIsPlaying(false);
        cbRef.current.onPlayingChange?.(false);
      }
    } catch {
      setIsBuffering(false);
      setError(classifyYouTubeError(5));
    }
    return () => {
      cancelled = true;
    };
  }, [active, isReady, videoId, effectiveTrackKey, stopPolling, scheduleAutoplayCheck]);

  const play = useCallback(() => {
    setNeedsUserTap(false);
    try { playerRef.current?.playVideo(); } catch { /* ignore */ }
  }, []);
  const pause = useCallback(() => {
    try { playerRef.current?.pauseVideo(); } catch { /* ignore */ }
  }, []);
  const toggle = useCallback(() => {
    if (isPlaying) pause();
    else play();
  }, [isPlaying, play, pause]);
  const seekTo = useCallback((sec: number) => {
    const safe = Math.max(0, sec);
    setCurrentSec(safe);
    try { playerRef.current?.seekTo(safe, true); } catch { /* ignore */ }
  }, []);
  const restart = useCallback(() => seekTo(0), [seekTo]);
  const setRate = useCallback((rate: number) => {
    try { playerRef.current?.setPlaybackRate(rate); } catch { /* ignore */ }
  }, []);
  const setVolume = useCallback((vol01: number) => {
    try { playerRef.current?.setVolume(Math.round(Math.max(0, Math.min(1, vol01)) * 100)); } catch { /* ignore */ }
  }, []);
  const setMuted = useCallback((muted: boolean) => {
    try {
      if (muted) playerRef.current?.mute();
      else playerRef.current?.unMute();
    } catch { /* ignore */ }
  }, []);

  return {
    isReady, isPlaying, isBuffering, needsUserTap, currentSec, durationSec, availableRates, error,
    play, pause, toggle, seekTo, restart, setRate, setVolume, setMuted,
  };
}
