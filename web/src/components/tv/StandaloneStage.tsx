import { useCallback, useEffect, useRef, useState, type CSSProperties, type MutableRefObject, type ReactNode } from 'react';
import { useYouTubePlayer } from '../../hooks/useYouTubePlayer';
import type { StandaloneTrack } from '../../lib/webKaraoke';
import { classifyYouTubeError } from '../../lib/youtubeApi';
import { CustomPlayerHud } from '../player/CustomPlayerHud';
import { EmbedErrorOverlay } from '../player/EmbedErrorOverlay';
import { fadeVolume } from '../../lib/playerTransitions';
import { exitImmersiveFullscreen, isStandalonePwa, requestImmersiveFullscreen } from '../../lib/pwaFullscreen';

export interface PlaybackProgressInfo {
  trackId: string;
  currentSec: number;
  durationSec: number;
  isPlaying: boolean;
}

interface StandaloneStageProps {
  current: StandaloneTrack;
  nextTrack?: StandaloneTrack | null;
  queueCount?: number;
  hasNext: boolean;
  isPlaying: boolean;
  tempo: number;
  localPitch: number;
  seekSeq?: number;
  seekTargetSec?: number;
  initialPositionSec?: number;
  videoRef: MutableRefObject<HTMLVideoElement | null>;
  topExtra?: ReactNode;
  children?: ReactNode;
  onEnded: () => void;
  onSkip: () => void;
  onTogglePlay: () => void;
  onPlayingChange?: (playing: boolean) => void;
  onPlaybackProgress?: (info: PlaybackProgressInfo) => void;
  onAvailableRates?: (rates: number[]) => void;
}

export function StandaloneStage({
  current,
  nextTrack,
  queueCount,
  hasNext,
  isPlaying,
  tempo,
  localPitch,
  seekSeq,
  seekTargetSec,
  initialPositionSec = 0,
  videoRef,
  topExtra,
  children,
  onEnded,
  onSkip,
  onTogglePlay,
  onPlayingChange,
  onPlaybackProgress,
  onAvailableRates,
}: StandaloneStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const ytContainerRef = useRef<HTMLDivElement | null>(null);
  const nextVideoRef = useRef<HTMLVideoElement | null>(null);
  const crossfadeRef = useRef<{ timer: number; startAt: number; nextId: string } | null>(null);
  const promotedPositionRef = useRef<{ id: string; position: number } | null>(null);
  const crossfadeEligible = current.source === 'local' && Boolean(current.localCacheKey && current.objectUrl) && nextTrack?.source === 'local' && Boolean(nextTrack.localCacheKey && nextTrack.objectUrl);
  const lastSeekSeqRef = useRef(seekSeq ?? 0);
  const initialPosAppliedRef = useRef<string | null>(null);

  const [retryKey, setRetryKey] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const fullscreenSupported =
    typeof document !== 'undefined' &&
    Boolean(
      document.fullscreenEnabled ||
        (document as Document & { webkitFullscreenEnabled?: boolean }).webkitFullscreenEnabled,
    );

  const [localPlaying, setLocalPlaying] = useState(false);
  const [localBuffering, setLocalBuffering] = useState(false);
  const [localNeedsTap, setLocalNeedsTap] = useState(false);
  const [localCurrentSec, setLocalCurrentSec] = useState(0);
  const [localDurationSec, setLocalDurationSec] = useState(0);
  const [localError, setLocalError] = useState<ReturnType<typeof classifyYouTubeError> | null>(null);
  const [ambientGlow, setAmbientGlow] = useState(() => { try { return localStorage.getItem('himig_player_ambient_v1') !== 'off'; } catch { return true; } });
  const trackStartedAtRef = useRef(Date.now());

  const isYouTube = current.source === 'youtube' && Boolean(current.videoId);

  const yt = useYouTubePlayer({
    containerRef: ytContainerRef,
    videoId: isYouTube ? `${current.videoId ?? ''}` : null,
    trackKey: isYouTube ? current.id : null,
    active: isYouTube,
    retryKey,
    initialTempo: tempo,
    initialVolume: volume,
    initialMuted: muted,
    initialPositionSec,
    onEnded,
    onPlayingChange,
    onAvailableRates,
    onProgress: (cur, dur, playing) => {
      onPlaybackProgress?.({
        trackId: current.videoId ? `yt_${current.videoId}` : current.id,
        currentSec: cur,
        durationSec: dur,
        isPlaying: playing,
      });
    },
  });

  // Reset local video state when track changes.
  useEffect(() => {
    setLocalError(null);
    setLocalNeedsTap(false);
    setLocalCurrentSec(0);
    setLocalDurationSec(0);
    trackStartedAtRef.current = Date.now();
  }, [current.id]);

  useEffect(() => () => {
    if (crossfadeRef.current) window.clearInterval(crossfadeRef.current.timer);
    crossfadeRef.current = null;
  }, [current.id, nextTrack?.id]);

  const ytPlaybackRef = useRef({ currentSec: 0, durationSec: 0, isPlaying: false });
  ytPlaybackRef.current = { currentSec: yt.currentSec, durationSec: yt.durationSec, isPlaying: yt.isPlaying };

  useEffect(() => {
    const id = window.setInterval(() => {
      const sec = isYouTube ? ytPlaybackRef.current.currentSec : (videoRef.current?.currentTime ?? 0);
      const dur = isYouTube ? ytPlaybackRef.current.durationSec : (videoRef.current?.duration ?? 0);
      const playing = isYouTube ? ytPlaybackRef.current.isPlaying : Boolean(videoRef.current && !videoRef.current.paused);
      const fadeIn = fadeVolume(0, 1, (Date.now() - trackStartedAtRef.current) / 450);
      const fadeOut = !crossfadeEligible && playing && dur > 0 && dur - sec <= 3 ? Math.max(0, (dur - sec) / 3) : 1;
      const actual = muted ? 0 : volume * Math.min(fadeIn, fadeOut);
      if (isYouTube) yt.setVolume(actual);
      else if (videoRef.current) videoRef.current.volume = actual;
    }, 200);
    return () => window.clearInterval(id);
  }, [current.id, isYouTube, muted, volume, videoRef, crossfadeEligible, yt.setVolume]);

  // Sync play/pause commands to active engine without fighting autoplay gesture gates.
  useEffect(() => {
    if (isYouTube) {
      if (!yt.isReady || yt.needsUserTap) return;
      if (isPlaying && !yt.isPlaying && !yt.isBuffering) yt.play();
      else if (!isPlaying && yt.isPlaying) yt.pause();
      return;
    }
    const el = videoRef.current;
    if (!el || !current.objectUrl) return;
    if (isPlaying) {
      if (el.paused) el.play().catch(() => { setLocalNeedsTap(true); onPlayingChange?.(false); });
    } else if (!el.paused) {
      el.pause();
    }
  }, [isPlaying, isYouTube, yt.isReady, yt.isPlaying, yt.isBuffering, yt.needsUserTap, yt.play, yt.pause, current.id, current.objectUrl, videoRef]);

  // Sync tempo & local pitch-via-rate.
  useEffect(() => {
    if (isYouTube) {
      if (yt.isReady) yt.setRate(tempo);
      return;
    }
    const el = videoRef.current;
    if (el && current.objectUrl) {
      const pitchRatio = Math.pow(2, localPitch / 12);
      el.playbackRate = Math.max(0.5, Math.min(2, tempo * (localPitch === 0 ? 1 : pitchRatio)));
      if ('preservesPitch' in el) {
        (el as HTMLVideoElement & { preservesPitch: boolean }).preservesPitch = localPitch === 0;
      }
    }
  }, [tempo, localPitch, isYouTube, yt.isReady, yt.setRate, current.id, current.objectUrl, videoRef]);

  // Sync remote seek / restart requests (monotonic seekSeq ensures repeat seeks to 0 fire).
  useEffect(() => {
    if (seekSeq === undefined || seekSeq === lastSeekSeqRef.current) return;
    lastSeekSeqRef.current = seekSeq;
    const target = Math.max(0, seekTargetSec ?? 0);
    if (isYouTube) yt.seekTo(target);
    else if (videoRef.current) {
      videoRef.current.currentTime = target;
      setLocalCurrentSec(target);
    }
  }, [seekSeq, seekTargetSec, isYouTube, yt.seekTo, videoRef]);

  // Track fullscreen state across browsers (standard + webkit).
  useEffect(() => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement || doc.webkitFullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      document.removeEventListener('webkitfullscreenchange', onFs);
    };
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    if (document.fullscreenElement || doc.webkitFullscreenElement) {
      void exitImmersiveFullscreen();
    } else {
      void requestImmersiveFullscreen(isStandalonePwa() ? document.documentElement : stageRef.current);
    }
  }, []);

  const handleSeek = useCallback((sec: number) => {
    if (isYouTube) yt.seekTo(sec);
    else if (videoRef.current) {
      videoRef.current.currentTime = sec;
      setLocalCurrentSec(sec);
    }
  }, [isYouTube, yt.seekTo, videoRef]);

  const handleVolumeChange = useCallback((vol: number) => {
    setVolume(vol);
    if (vol > 0 && muted) setMuted(false);
    if (isYouTube) {
      yt.setVolume(vol);
      if (vol > 0) yt.setMuted(false);
    } else if (videoRef.current) {
      videoRef.current.volume = vol;
      if (vol > 0) videoRef.current.muted = false;
    }
  }, [isYouTube, muted, yt.setVolume, yt.setMuted, videoRef]);

  const handleToggleMute = useCallback(() => {
    const next = !muted;
    setMuted(next);
    if (isYouTube) yt.setMuted(next);
    else if (videoRef.current) videoRef.current.muted = next;
  }, [isYouTube, muted, yt.setMuted, videoRef]);

  const activeError = isYouTube ? yt.error : localError;
  const upcomingCount = queueCount ?? (nextTrack ? 1 : 0);
  const upcomingLabel = upcomingCount === 1 ? '1 song next' : `${upcomingCount} songs next`;

  return (
    <div ref={stageRef} className={`himig-stage ${ambientGlow ? 'ambient-glow-on' : ''}`} style={{ '--stage-thumbnail': current.thumbnailUrl ? `url("${current.thumbnailUrl}")` : 'none' } as CSSProperties}>
      <div className="himig-queue-ticker" aria-label="Upcoming queue summary">
        <span className="himig-queue-ticker-count tabular">
          <span className="himig-queue-ticker-dot" aria-hidden="true" />
          {upcomingLabel}
        </span>
        <span className="himig-queue-ticker-next">
          {nextTrack ? (
            <>Next: <strong>{nextTrack.title}</strong></>
          ) : (
            'No next song'
          )}
        </span>
      </div>
      <div className="himig-stage-media">
        {isYouTube ? (
          <div key={retryKey} ref={ytContainerRef} style={{ width: '100%', height: '100%' }} />
        ) : current.objectUrl ? (
          <video
            key={current.id}
            ref={videoRef}
            src={current.objectUrl}
            playsInline
            autoPlay
            onPlay={() => { setLocalPlaying(true); setLocalNeedsTap(false); onPlayingChange?.(true); }}
            onPause={() => { setLocalPlaying(false); onPlayingChange?.(false); }}
            onWaiting={() => setLocalBuffering(true)}
            onPlaying={() => setLocalBuffering(false)}
            onLoadedMetadata={(e) => {
              const dur = e.currentTarget.duration || 0;
              setLocalDurationSec(dur);
              const promoted = promotedPositionRef.current?.id === current.id ? promotedPositionRef.current.position : 0;
              if (promotedPositionRef.current?.id === current.id) promotedPositionRef.current = null;
              const target = promoted > 0 ? promoted : initialPositionSec;
              if (initialPosAppliedRef.current !== current.id && target > 0.2 && (dur <= 0 || target < dur - 0.2)) {
                initialPosAppliedRef.current = current.id;
                e.currentTarget.currentTime = target;
                setLocalCurrentSec(target);
              }
            }}
            onTimeUpdate={(e) => {
              const cur = e.currentTarget.currentTime || 0;
              const dur = e.currentTarget.duration || 0;
              setLocalCurrentSec(cur);
              if (dur > 0) setLocalDurationSec(dur);
              const nextVideo = nextVideoRef.current;
              if (crossfadeEligible && nextTrack && !crossfadeRef.current && dur > 0 && dur - cur <= 2.5 && nextVideo) {
                const currentVideo = e.currentTarget;
                crossfadeRef.current = { timer: 0, startAt: Date.now(), nextId: nextTrack.id };
                nextVideo.currentTime = 0;
                void nextVideo.play().then(() => {
                  const startedAt = Date.now();
                  const timer = window.setInterval(() => {
                    const progress = Math.min(1, (Date.now() - startedAt) / 2500);
                    currentVideo.volume = muted ? 0 : volume * (1 - progress);
                    nextVideo.volume = muted ? 0 : volume * progress;
                    if (progress >= 1) {
                      window.clearInterval(timer);
                      promotedPositionRef.current = { id: nextTrack.id, position: nextVideo.currentTime };
                      crossfadeRef.current = { timer, startAt: startedAt, nextId: nextTrack.id };
                      onEnded();
                    }
                  }, 50);
                  crossfadeRef.current = { timer, startAt: startedAt, nextId: nextTrack.id };
                }).catch(() => { crossfadeRef.current = null; });
              }
              onPlaybackProgress?.({ trackId: current.id, currentSec: cur, durationSec: dur, isPlaying: !e.currentTarget.paused });
            }}
            onEnded={() => { if (!crossfadeRef.current) onEnded(); }}
            onError={() => setLocalError(classifyYouTubeError(5))}
          />
        ) : null}
        {crossfadeEligible && nextTrack?.objectUrl && <video ref={nextVideoRef} src={nextTrack.objectUrl} preload="auto" playsInline aria-hidden="true" style={{ display: 'none' }} />}
      </div>

      {!activeError && (
        <CustomPlayerHud
          title={current.title}
          singerName={current.singerName}
          isPlaying={isYouTube ? yt.isPlaying : localPlaying}
          isBuffering={isYouTube ? yt.isBuffering : localBuffering}
          needsUserTap={isYouTube ? yt.needsUserTap : localNeedsTap}
          currentSec={isYouTube ? yt.currentSec : localCurrentSec}
          durationSec={isYouTube ? yt.durationSec : localDurationSec}
          tempo={tempo}
          pitch={isYouTube ? 0 : localPitch}
          volume={volume}
          muted={muted}
          isFullscreen={isFullscreen}
          fullscreenSupported={fullscreenSupported}
          onTogglePlay={() => {
            if (isYouTube && yt.needsUserTap) {
              if (isStandalonePwa()) void requestImmersiveFullscreen(document.documentElement);
              yt.play();
            } else if (!isYouTube && localNeedsTap) {
              if (isStandalonePwa()) void requestImmersiveFullscreen(document.documentElement);
              videoRef.current?.play().catch(() => undefined);
            } else onTogglePlay();
          }}
          onSeek={handleSeek}
          onRestart={() => handleSeek(0)}
          onSkip={onSkip}
          onVolumeChange={handleVolumeChange}
          onToggleMute={handleToggleMute}
          onToggleFullscreen={handleToggleFullscreen}
          topExtra={<>{topExtra}<button type="button" className="himig-hud-btn" aria-pressed={ambientGlow} aria-label={ambientGlow ? 'Disable ambient glow' : 'Enable ambient glow'} onClick={() => setAmbientGlow((enabled) => { const next = !enabled; try { localStorage.setItem('himig_player_ambient_v1', next ? 'on' : 'off'); } catch { /* ignore */ } return next; })}>Glow</button></>}
        />
      )}

      {activeError && (
        <EmbedErrorOverlay
          error={activeError}
          videoId={current.videoId}
          hasNext={hasNext}
          topExtra={topExtra}
          onSkip={onSkip}
          onRetry={isYouTube ? () => setRetryKey((k) => k + 1) : undefined}
        />
      )}

      {children}
    </div>
  );
}
