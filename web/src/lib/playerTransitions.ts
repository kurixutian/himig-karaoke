export function fadeVolume(from: number, to: number, progress: number): number {
  const t = Math.max(0, Math.min(1, progress));
  return Math.max(0, Math.min(1, from + (to - from) * t));
}
