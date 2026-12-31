export const YT_PLAYER_STATE = {
  UNSTARTED: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
  CUED: 5,
} as const;

export type YtPlayerStateCode = (typeof YT_PLAYER_STATE)[keyof typeof YT_PLAYER_STATE] | number;

export interface YtOnErrorEvent {
  data: number;
}

export interface YtOnStateChangeEvent {
  data: YtPlayerStateCode;
}

export interface YtPlayerVars {
  autoplay?: 0 | 1;
  controls?: 0 | 1;
  iv_load_policy?: 1 | 3;
  fs?: 0 | 1;
  playsinline?: 0 | 1;
  rel?: 0 | 1;
  disablekb?: 0 | 1;
  origin?: string;
}

export interface YtPlayerInstance {
  playVideo: () => void;
  pauseVideo: () => void;
  loadVideoById: (options: string | { videoId: string; startSeconds?: number; suggestedQuality?: string }) => void;
  cueVideoById?: (options: string | { videoId: string; startSeconds?: number; suggestedQuality?: string }) => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => YtPlayerStateCode;
  setPlaybackRate: (suggestedRate: number) => void;
  getAvailablePlaybackRates: () => number[];
  setVolume: (volume: number) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  destroy: () => void;
}

export interface YtPlayerOptions {
  videoId: string;
  width?: string | number;
  height?: string | number;
  playerVars?: YtPlayerVars;
  events?: {
    onReady?: (event: { target: YtPlayerInstance }) => void;
    onStateChange?: (event: YtOnStateChangeEvent) => void;
    onError?: (event: YtOnErrorEvent) => void;
  };
}

export interface YtNamespace {
  Player: new (element: HTMLElement | string, options: YtPlayerOptions) => YtPlayerInstance;
  PlayerState: typeof YT_PLAYER_STATE;
}

declare global {
  interface Window {
    YT?: YtNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

export interface ClassifiedYouTubeError {
  code: number;
  title: string;
  detail: string;
  canRetry: boolean;
}

const YT_KARAOKE_RATES = [0.75, 1, 1.25] as const;
const LOCAL_KARAOKE_RATES = [0.85, 0.9, 0.95, 1, 1.05, 1.1] as const;

let apiLoadPromise: Promise<YtNamespace> | null = null;

export function loadYouTubeIframeApi(): Promise<YtNamespace> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('YouTube IFrame API requires a browser environment'));
  }
  if (window.YT?.Player) {
    return Promise.resolve(window.YT);
  }
  if (apiLoadPromise) return apiLoadPromise;

  apiLoadPromise = new Promise<YtNamespace>((resolve, reject) => {
    const prevReady = window.onYouTubeIframeAPIReady;
    const timeout = window.setTimeout(() => {
      apiLoadPromise = null;
      reject(new Error('Timed out loading YouTube IFrame API'));
    }, 12_000);

    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      prevReady?.();
      if (window.YT?.Player) resolve(window.YT);
      else {
        apiLoadPromise = null;
        reject(new Error('YouTube IFrame API loaded without YT.Player'));
      }
    };

    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => {
        window.clearTimeout(timeout);
        apiLoadPromise = null;
        reject(new Error('Failed to load YouTube IFrame API script'));
      };
      document.head.appendChild(script);
    }
  });

  return apiLoadPromise;
}

export function classifyYouTubeError(code: number): ClassifiedYouTubeError {
  switch (code) {
    case 2:
      return { code, title: 'Invalid video link', detail: 'The YouTube video ID could not be loaded.', canRetry: false };
    case 5:
      return { code, title: 'Player error', detail: 'This browser could not play the video stream.', canRetry: true };
    case 100:
      return { code, title: 'Video not found', detail: 'This song was removed or set to private.', canRetry: false };
    case 101:
    case 150:
      return { code, title: 'Embed blocked by owner', detail: 'The uploader disabled playback inside other apps. Try another karaoke version.', canRetry: false };
    case 153:
      return { code, title: 'Player configuration rejected', detail: 'YouTube blocked this embedded request. Open on YouTube or skip.', canRetry: true };
    default:
      return { code, title: 'Video unavailable', detail: `Playback failed (error ${code}). Try another version.`, canRetry: true };
  }
}

export function getSupportedTempoSteps(
  source: 'youtube' | 'local',
  ytRates?: readonly number[],
): number[] {
  if (source === 'local') return [...LOCAL_KARAOKE_RATES];
  if (!ytRates || ytRates.length === 0) return [...YT_KARAOKE_RATES];
  const filtered = YT_KARAOKE_RATES.filter((r) => ytRates.includes(r));
  return filtered.length > 0 ? [...filtered] : [...YT_KARAOKE_RATES];
}
