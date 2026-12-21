import {
  MAX_SINGER_NAME_LEN,
  PITCH_MAX,
  PITCH_MIN,
  REACTION_KINDS,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  TEMPO_MAX,
  TEMPO_MIN,
  VOLUME_MAX,
  VOLUME_MIN,
  type ReactionKind,
} from './constants.js';

export interface ByteRange {
  start: number;
  end: number;
  length: number;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function isValidRoomCode(raw: string): boolean {
  const code = normalizeRoomCode(raw);
  if (code.length !== ROOM_CODE_LENGTH) return false;
  for (const ch of code) {
    if (!ROOM_CODE_ALPHABET.includes(ch)) return false;
  }
  return true;
}

export function sanitizeSingerName(raw: unknown, fallback = 'Guest'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\r\n\t<>]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, MAX_SINGER_NAME_LEN);
}

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampPitch(semitones: number): number {
  return Math.round(clampNumber(semitones, PITCH_MIN, PITCH_MAX));
}

export function clampTempo(tempo: number): number {
  return Math.round(clampNumber(tempo, TEMPO_MIN, TEMPO_MAX) * 100) / 100;
}

export function clampVolume(volume: number): number {
  return Math.round(clampNumber(volume, VOLUME_MIN, VOLUME_MAX) * 100) / 100;
}

export function semitonesToPitchRatio(semitones: number): number {
  return Math.pow(2, clampPitch(semitones) / 12);
}

export function isReactionKind(raw: unknown): raw is ReactionKind {
  return typeof raw === 'string' && (REACTION_KINDS as readonly string[]).includes(raw);
}

export function isValidYouTubeId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{11}$/.test(id.trim());
}

/**
 * Parses an HTTP `Range: bytes=start-end` header safely against a known total file size.
 * Returns null if the header is absent/malformed, or `'invalid'` if unsatisfiable (416).
 */
export function parseByteRange(
  header: string | undefined,
  totalSize: number,
): ByteRange | 'invalid' | null {
  if (!header || !header.startsWith('bytes=')) return null;
  if (!Number.isFinite(totalSize) || totalSize <= 0) return 'invalid';

  const spec = header.slice(6).split(',')[0]?.trim();
  if (!spec) return null;

  const dashIdx = spec.indexOf('-');
  if (dashIdx === -1) return 'invalid';

  const startStr = spec.slice(0, dashIdx).trim();
  const endStr = spec.slice(dashIdx + 1).trim();

  if (!startStr && !endStr) return 'invalid';

  let start: number;
  let end: number;

  if (!startStr) {
    const suffixLen = Number(endStr);
    if (!Number.isInteger(suffixLen) || suffixLen <= 0) return 'invalid';
    start = Math.max(0, totalSize - suffixLen);
    end = totalSize - 1;
  } else {
    start = Number(startStr);
    if (!Number.isInteger(start) || start < 0 || start >= totalSize) return 'invalid';
    if (!endStr) {
      end = totalSize - 1;
    } else {
      end = Number(endStr);
      if (!Number.isInteger(end) || end < start) return 'invalid';
      end = Math.min(end, totalSize - 1);
    }
  }

  return {
    start,
    end,
    length: end - start + 1,
  };
}
