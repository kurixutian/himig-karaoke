import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Capabilities } from '@himig-karaoke/shared';

const execFileAsync = promisify(execFile);

export interface ProbeResult {
  hasYtDlp: boolean;
  hasFfmpeg: boolean;
  hasRubberband: boolean;
  ytDlpVersion: string | null;
  ffmpegVersion: string | null;
}

async function runProbe(bin: string, args: string[], timeoutMs = 4000): Promise<string | null> {
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      timeout: timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true,
    });
    return `${stdout}\n${stderr}`.trim();
  } catch {
    return null;
  }
}

export async function probeTools(): Promise<ProbeResult> {
  const [ytDlpOut, ffmpegVerOut, ffmpegFiltersOut] = await Promise.all([
    runProbe('yt-dlp', ['--version']),
    runProbe('ffmpeg', ['-version']),
    runProbe('ffmpeg', ['-hide_banner', '-filters']),
  ]);

  const hasYtDlp = ytDlpOut !== null && ytDlpOut.length > 0;
  const hasFfmpeg = ffmpegVerOut !== null && ffmpegVerOut.length > 0;
  const hasRubberband =
    hasFfmpeg && ffmpegFiltersOut !== null && /\brubberband\b/.test(ffmpegFiltersOut);

  return {
    hasYtDlp,
    hasFfmpeg,
    hasRubberband,
    ytDlpVersion: hasYtDlp ? ytDlpOut.split('\n')[0]?.trim() || null : null,
    ffmpegVersion: hasFfmpeg ? ffmpegVerOut.split('\n')[0]?.trim() || null : null,
  };
}

export function buildCapabilities(
  probe: ProbeResult,
  localTrackCount: number,
  cacheEnabled: boolean,
): Capabilities {
  return {
    youtube: probe.hasYtDlp,
    ffmpeg: probe.hasFfmpeg,
    pitchShift: probe.hasRubberband,
    cache: cacheEnabled,
    localLibrary: true,
    localTrackCount,
    vocalToggle: probe.hasFfmpeg,
    androidHost: false,
    mdns: false,
  };
}
