import type { ReactionKind } from '@himig-karaoke/shared';

export function formatDuration(seconds: number | null | undefined): string {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) return '--:--';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatPitch(semitones: number): string {
  if (!semitones) return 'Key 0';
  return semitones > 0 ? `Key +${semitones}` : `Key ${semitones}`;
}

export function reactionLabel(kind: ReactionKind): string {
  switch (kind) {
    case 'clap': return '👏 Applause';
    case 'heart': return '❤️ Love';
    case 'fire': return '🔥 Fire';
    case 'encore': return '🎤 Encore';
    case 'laugh': return '😂 Laugh';
    case 'celebrate': return '🎉 Celebrate';
  }
}

export function appendAuthToken(mediaUrl: string | null, token: string | null): string | null {
  if (!mediaUrl || !token) return mediaUrl;
  const sep = mediaUrl.includes('?') ? '&' : '?';
  return `${mediaUrl}${sep}token=${encodeURIComponent(token)}`;
}
