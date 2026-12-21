export const PROTOCOL_VERSION = 1;
export const DEFAULT_PORT = 8555;

/** Unambiguous uppercase alphanumeric set (excludes 0, O, 1, I, L). */
export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const ROOM_CODE_LENGTH = 5;

export const DEFAULT_KARAOKE_SUFFIX = 'karaoke';

export const PITCH_MIN = -6;
export const PITCH_MAX = 6;
export const TEMPO_MIN = 0.75;
export const TEMPO_MAX = 1.25;
export const VOLUME_MIN = 0;
export const VOLUME_MAX = 1;

export const SKIP_NOTICE_DURATION_MS = 5000;
export const SCORE_CARD_DURATION_MS = 5000;
export const REACTION_MIN_INTERVAL_MS = 750;
export const SSE_KEEPALIVE_MS = 15000;
export const MAX_SINGER_NAME_LEN = 32;
export const MAX_QUEUE_SIZE = 200;

export const SUPPORTED_VIDEO_EXTS = ['.mp4', '.mkv', '.webm'] as const;
export const SUPPORTED_AUDIO_EXTS = ['.mp3', '.m4a', '.flac'] as const;
export const SUPPORTED_MEDIA_EXTS = [
  ...SUPPORTED_VIDEO_EXTS,
  ...SUPPORTED_AUDIO_EXTS,
] as const;

export const SSE_EVENTS = {
  ROOM_STATE: 'room_state',
  PLAYBACK_TICK: 'playback_tick',
  REACTION: 'reaction',
  SCORE_CARD: 'score_card',
  NOTICE: 'notice',
} as const;

export const ErrorCodes = {
  FORBIDDEN_LAN_ONLY: 'FORBIDDEN_LAN_ONLY',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  RATE_LIMITED: 'RATE_LIMITED',
  INVALID_CODE: 'INVALID_CODE',
  INVALID_PIN: 'INVALID_PIN',
  INVALID_INPUT: 'INVALID_INPUT',
  NOT_FOUND: 'NOT_FOUND',
  QUEUE_FULL: 'QUEUE_FULL',
  YOUTUBE_UNAVAILABLE: 'YOUTUBE_UNAVAILABLE',
  STREAM_FAILED: 'STREAM_FAILED',
  PITCH_UNAVAILABLE: 'PITCH_UNAVAILABLE',
  PLAYER_CONFLICT: 'PLAYER_CONFLICT',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

export const REACTION_KINDS = ['clap', 'heart', 'fire', 'encore'] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];
