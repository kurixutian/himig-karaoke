import { spawn } from 'node:child_process';
import { createReadStream, statSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  ErrorCodes,
  clampPitch,
  parseByteRange,
  semitonesToPitchRatio,
  type VocalChannelMode,
} from '@himig-karaoke/shared';
import { sendError, setCommonHeaders } from './httpHelpers.js';
import { getMimeType } from './mime.js';

export function buildPitchFilterArgs(pitchSemitones: number): string[] {
  const clamped = clampPitch(pitchSemitones);
  if (clamped === 0) return [];
  const ratio = semitonesToPitchRatio(clamped).toFixed(5);
  return [`rubberband=pitch=${ratio}`];
}

export function buildVocalChannelFilter(mode: VocalChannelMode): string | null {
  // Multiplex KTV files place music on one channel and vocal guide on the other.
  if (mode === 'left') return 'pan=stereo|c0=c0|c1=c0';
  if (mode === 'right') return 'pan=stereo|c0=c1|c1=c1';
  return null;
}

export function buildAudioFilterArgs(
  pitchSemitones: number,
  vocalChannel: VocalChannelMode = 'both',
): string[] {
  const filters: string[] = [];
  const pan = buildVocalChannelFilter(vocalChannel);
  if (pan) filters.push(pan);
  filters.push(...buildPitchFilterArgs(pitchSemitones));
  return filters;
}

export function streamLocalFile(
  req: IncomingMessage,
  res: ServerResponse,
  filePath: string,
): void {
  let stats;
  try {
    stats = statSync(filePath);
  } catch {
    sendError(res, 404, ErrorCodes.NOT_FOUND, 'Media file not found');
    return;
  }

  const totalSize = stats.size;
  const contentType = getMimeType(filePath);
  const parsed = parseByteRange(req.headers.range, totalSize);

  setCommonHeaders(res);
  if (parsed === 'invalid') {
    res.writeHead(416, {
      'Content-Range': `bytes */${totalSize}`,
      'Accept-Ranges': 'bytes',
    });
    res.end();
    return;
  }

  if (parsed) {
    res.writeHead(206, {
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${parsed.start}-${parsed.end}/${totalSize}`,
      'Content-Length': parsed.length,
      'Cache-Control': 'private, max-age=60',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = createReadStream(filePath, { start: parsed.start, end: parsed.end });
    stream.on('error', () => {
      if (!res.writableEnded) res.end();
    });
    req.on('close', () => stream.destroy());
    stream.pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Content-Length': totalSize,
    'Cache-Control': 'private, max-age=60',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(filePath);
  stream.on('error', () => {
    if (!res.writableEnded) res.end();
  });
  req.on('close', () => stream.destroy());
  stream.pipe(res);
}

/**
 * Streams a local file or resolved HTTP URL with audio-only pitch shifting (`-c:v copy`).
 * Falls back cleanly if ffmpeg exits early or the client disconnects.
 */
export function streamWithFfmpegPitch(
  req: IncomingMessage,
  res: ServerResponse,
  inputSource: string,
  pitchSemitones: number,
  seekSec = 0,
  vocalChannel: VocalChannelMode = 'both',
): void {
  const filters = buildAudioFilterArgs(pitchSemitones, vocalChannel);
  const args: string[] = ['-hide_banner', '-loglevel', 'error'];
  if (seekSec > 0 && Number.isFinite(seekSec)) {
    args.push('-ss', seekSec.toFixed(2));
  }
  args.push('-i', inputSource);
  args.push('-c:v', 'copy');
  if (filters.length > 0) {
    args.push('-af', filters.join(','));
  }
  args.push(
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-movflags',
    'frag_keyframe+empty_moov+default_base_moof',
    '-f',
    'mp4',
    'pipe:1',
  );

  setCommonHeaders(res);
  res.writeHead(200, {
    'Content-Type': 'video/mp4',
    'Cache-Control': 'no-store',
  });

  const proc = spawn('ffmpeg', args, {
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const cleanup = () => {
    if (!proc.killed) {
      proc.kill('SIGTERM');
    }
  };
  req.on('close', cleanup);
  proc.stdout.pipe(res);
  proc.on('error', () => {
    if (!res.writableEnded) res.end();
  });
  proc.on('close', () => {
    if (!res.writableEnded) res.end();
  });
}

/**
 * Proxies an upstream HTTP/HTTPS media URL through the host so remote TVs never
 * receive expiring IP-bound YouTube CDN URLs directly. Supports HTTP Range.
 */
export function proxyRemoteMedia(
  req: IncomingMessage,
  res: ServerResponse,
  targetUrl: string,
  redirectDepth = 0,
): void {
  if (redirectDepth > 5) {
    sendError(res, 502, ErrorCodes.STREAM_FAILED, 'Too many upstream redirects');
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    sendError(res, 502, ErrorCodes.STREAM_FAILED, 'Invalid upstream media URL');
    return;
  }

  const client = parsedUrl.protocol === 'https:' ? https : http;
  const headers: Record<string, string> = {};
  if (req.headers.range) headers.Range = req.headers.range;
  headers['User-Agent'] = 'Mozilla/5.0';

  const upstreamReq = client.request(
    parsedUrl,
    { method: req.method === 'HEAD' ? 'HEAD' : 'GET', headers },
    (upstreamRes) => {
      const code = upstreamRes.statusCode ?? 502;
      if (code >= 300 && code < 400 && upstreamRes.headers.location) {
        upstreamRes.resume();
        const nextUrl = new URL(upstreamRes.headers.location, parsedUrl).toString();
        proxyRemoteMedia(req, res, nextUrl, redirectDepth + 1);
        return;
      }

      setCommonHeaders(res);
      const outHeaders: Record<string, string | number> = {
        'Content-Type': upstreamRes.headers['content-type'] ?? 'video/mp4',
        'Accept-Ranges': upstreamRes.headers['accept-ranges'] ?? 'bytes',
        'Cache-Control': 'no-store',
      };
      if (upstreamRes.headers['content-length']) {
        outHeaders['Content-Length'] = upstreamRes.headers['content-length'];
      }
      if (upstreamRes.headers['content-range']) {
        outHeaders['Content-Range'] = upstreamRes.headers['content-range'];
      }
      res.writeHead(code, outHeaders);
      upstreamRes.pipe(res);
    },
  );

  upstreamReq.on('error', () => {
    if (!res.headersSent) {
      sendError(res, 502, ErrorCodes.STREAM_FAILED, 'Upstream media stream failed');
    } else if (!res.writableEnded) {
      res.end();
    }
  });
  req.on('close', () => upstreamReq.destroy());
  upstreamReq.end();
}
