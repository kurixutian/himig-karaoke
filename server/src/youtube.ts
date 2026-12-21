import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { isValidYouTubeId, type CacheItemSummary, type CachePolicy, type CacheStatusResponse, type YouTubeResult } from '@himig-karaoke/shared';

const execFileAsync = promisify(execFile);

export interface ResolvedYouTubeMedia {
  videoId: string;
  cachedPath: string | null;
  streamUrl: string | null;
  audioUrl: string | null;
  expiresAt: number;
}

export type ExecRunner = (bin: string, args: string[], timeoutMs: number) => Promise<string>;

const defaultExecRunner: ExecRunner = async (bin, args, timeoutMs) => {
  const { stdout } = await execFileAsync(bin, args, {
    timeout: timeoutMs,
    maxBuffer: 8 * 1024 * 1024,
    windowsHide: true,
  });
  return stdout;
};

const RESOLVE_TTL_MS = 25 * 60 * 1000;

/** Preferred yt-dlp format selector: H.264 (AVC) + AAC MP4 up to 1080p for budget TV HW decode. */
export function selectYouTubeFormat(hasFfmpeg: boolean): string {
  if (hasFfmpeg) {
    return 'bestvideo[vcodec^=avc1][height<=1080]+bestaudio[acodec^=mp4a]/best[vcodec^=avc1][ext=mp4]/best[ext=mp4]/best';
  }
  return 'best[vcodec^=avc1][ext=mp4][height<=720]/best[ext=mp4][height<=720]/best[ext=mp4]/best';
}

export function parseYtDlpSearchJson(rawOutput: string): YouTubeResult[] {
  const results: YouTubeResult[] = [];
  for (const line of rawOutput.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const item = JSON.parse(trimmed) as Record<string, unknown>;
      const videoId = typeof item.id === 'string' ? item.id : '';
      if (!isValidYouTubeId(videoId)) continue;
      const title = typeof item.title === 'string' ? item.title : 'Untitled';
      const channel =
        typeof item.uploader === 'string'
          ? item.uploader
          : typeof item.channel === 'string'
            ? item.channel
            : 'YouTube';
      const durationSec =
        typeof item.duration === 'number' && Number.isFinite(item.duration)
          ? Math.round(item.duration)
          : null;
      const thumb =
        typeof item.thumbnail === 'string' && item.thumbnail
          ? item.thumbnail
          : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

      results.push({
        id: `yt_${videoId}`,
        videoId,
        source: 'youtube',
        title,
        channel,
        durationSec,
        thumbnailUrl: thumb,
      });
    } catch {
      // ignore malformed line
    }
  }
  return results;
}

export class YouTubeService {
  private readonly cacheDir: string;
  private readonly maxCacheBytes: number;
  private readonly hasYtDlp: boolean;
  private readonly hasFfmpeg: boolean;
  private readonly runner: ExecRunner;
  private readonly resolved = new Map<string, ResolvedYouTubeMedia>();
  private readonly inflight = new Map<string, Promise<ResolvedYouTubeMedia>>();
  private cachePolicy: CachePolicy;

  constructor(options: {
    cacheDir: string;
    maxCacheBytes: number;
    hasYtDlp: boolean;
    hasFfmpeg: boolean;
    cachePolicy: CachePolicy;
    runner?: ExecRunner;
  }) {
    this.cacheDir = resolve(options.cacheDir);
    this.maxCacheBytes = options.maxCacheBytes;
    this.hasYtDlp = options.hasYtDlp;
    this.hasFfmpeg = options.hasFfmpeg;
    this.cachePolicy = options.cachePolicy;
    this.runner = options.runner ?? defaultExecRunner;
    try {
      mkdirSync(this.cacheDir, { recursive: true });
    } catch {
      // ignore if read-only
    }
  }

  setCachePolicy(policy: CachePolicy): void {
    this.cachePolicy = policy;
  }

  getCacheStatus(): CacheStatusResponse {
    const items: CacheItemSummary[] = [];
    let totalBytes = 0;
    try {
      for (const file of readdirSync(this.cacheDir)) {
        if (!file.endsWith('.mp4')) continue;
        const videoId = file.slice(0, -4);
        if (!isValidYouTubeId(videoId)) continue;
        const st = statSync(join(this.cacheDir, file));
        totalBytes += st.size;
        items.push({
          videoId,
          trackId: `yt_${videoId}`,
          sizeBytes: st.size,
          updatedAt: Math.round(st.mtimeMs),
        });
      }
      items.sort((a, b) => b.updatedAt - a.updatedAt);
    } catch {
      // ignore read errors
    }
    return {
      policy: this.cachePolicy,
      totalBytes,
      maxBytes: this.maxCacheBytes,
      items,
    };
  }

  deleteCached(videoId: string): boolean {
    if (!isValidYouTubeId(videoId)) return false;
    const target = join(this.cacheDir, `${videoId}.mp4`);
    if (!existsSync(target)) return false;
    try {
      unlinkSync(target);
      this.resolved.delete(videoId);
      return true;
    } catch {
      return false;
    }
  }

  clearCache(): number {
    let removed = 0;
    try {
      for (const file of readdirSync(this.cacheDir)) {
        if (!file.endsWith('.mp4')) continue;
        try {
          unlinkSync(join(this.cacheDir, file));
          removed += 1;
        } catch {
          // ignore
        }
      }
      this.resolved.clear();
    } catch {
      // ignore
    }
    return removed;
  }

  getCachedPath(videoId: string): string | null {
    if (!isValidYouTubeId(videoId)) return null;
    const candidate = join(this.cacheDir, `${videoId}.mp4`);
    return existsSync(candidate) ? candidate : null;
  }

  async search(query: string, limit = 10): Promise<YouTubeResult[]> {
    if (!this.hasYtDlp) {
      throw new Error('YOUTUBE_UNAVAILABLE');
    }
    const clean = query.trim();
    if (!clean) return [];
    const safeLimit = Math.min(20, Math.max(1, Math.round(limit)));
    const stdout = await this.runner(
      'yt-dlp',
      [
        `ytsearch${safeLimit}:${clean}`,
        '--dump-json',
        '--flat-playlist',
        '--no-warnings',
        '--skip-download',
      ],
      18_000,
    );
    return parseYtDlpSearchJson(stdout);
  }

  async resolve(videoId: string, forceCache = false): Promise<ResolvedYouTubeMedia> {
    if (!isValidYouTubeId(videoId)) {
      throw new Error('INVALID_YOUTUBE_ID');
    }

    const cached = this.getCachedPath(videoId);
    if (cached) {
      return {
        videoId,
        cachedPath: cached,
        streamUrl: null,
        audioUrl: null,
        expiresAt: Date.now() + 24 * 60 * 60 * 1000,
      };
    }

    if (!this.hasYtDlp) {
      throw new Error('YOUTUBE_UNAVAILABLE');
    }

    const existing = this.resolved.get(videoId);
    if (existing && existing.expiresAt > Date.now() && !forceCache) {
      return existing;
    }

    const pending = this.inflight.get(videoId);
    if (pending) return pending;

    const shouldDownload = forceCache || this.cachePolicy === 'auto';
    const promise = (shouldDownload ? this.downloadToCache(videoId) : this.resolveStreamUrl(videoId))
      .finally(() => this.inflight.delete(videoId));

    this.inflight.set(videoId, promise);
    return promise;
  }

  private async resolveStreamUrl(videoId: string): Promise<ResolvedYouTubeMedia> {
    const format = selectYouTubeFormat(false);
    const stdout = await this.runner(
      'yt-dlp',
      ['-f', format, '-g', '--no-playlist', '--no-warnings', `https://www.youtube.com/watch?v=${videoId}`],
      20_000,
    );
    const urls = stdout.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.startsWith('http'));
    if (urls.length === 0) {
      throw new Error('NO_PLAYABLE_STREAM');
    }
    const result: ResolvedYouTubeMedia = {
      videoId,
      cachedPath: null,
      streamUrl: urls[0],
      audioUrl: urls[1] ?? null,
      expiresAt: Date.now() + RESOLVE_TTL_MS,
    };
    this.resolved.set(videoId, result);
    return result;
  }

  private async downloadToCache(videoId: string): Promise<ResolvedYouTubeMedia> {
    mkdirSync(this.cacheDir, { recursive: true });
    const outPath = join(this.cacheDir, `${videoId}.mp4`);
    const format = selectYouTubeFormat(this.hasFfmpeg);
    const args = ['-f', format, '--no-playlist', '--no-warnings', '-o', outPath];
    if (this.hasFfmpeg) {
      args.push('--merge-output-format', 'mp4');
    }
    args.push(`https://www.youtube.com/watch?v=${videoId}`);
    await this.runner('yt-dlp', args, 120_000);
    this.enforceCacheLimit();
    if (!existsSync(outPath)) {
      return this.resolveStreamUrl(videoId);
    }
    const result: ResolvedYouTubeMedia = {
      videoId,
      cachedPath: outPath,
      streamUrl: null,
      audioUrl: null,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    };
    this.resolved.set(videoId, result);
    return result;
  }

  private enforceCacheLimit(): void {
    try {
      const files = readdirSync(this.cacheDir)
        .filter((f) => f.endsWith('.mp4'))
        .map((f) => {
          const full = join(this.cacheDir, f);
          const st = statSync(full);
          return { full, size: st.size, mtime: st.mtimeMs };
        })
        .sort((a, b) => a.mtime - b.mtime);

      let total = files.reduce((acc, f) => acc + f.size, 0);
      for (const f of files) {
        if (total <= this.maxCacheBytes) break;
        try {
          unlinkSync(f.full);
          total -= f.size;
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }
}
