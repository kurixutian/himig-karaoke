import type { IncomingMessage, ServerResponse } from 'node:http';
import { DEFAULT_KARAOKE_SUFFIX, ErrorCodes, clampPitch, type VocalChannelMode } from '@himig-karaoke/shared';
import type { AppContext } from '../context.js';
import { extractSessionToken, sendError, sendJson } from '../httpHelpers.js';
import { proxyRemoteMedia, streamLocalFile, streamWithFfmpegPitch } from '../mediaStream.js';

export async function handleLibraryRoutes(
  ctx: AppContext,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  clientIp: string,
): Promise<boolean> {
  const { pathname } = url;
  const method = req.method ?? 'GET';

  if (method === 'GET' && pathname === '/api/library') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    const q = url.searchParams.get('q') ?? '';
    const limit = Number(url.searchParams.get('limit') ?? '100');
    const offset = Number(url.searchParams.get('offset') ?? '0');
    const { tracks, total } = ctx.library.list(q, Number.isFinite(limit) ? limit : 100, Number.isFinite(offset) ? offset : 0);
    sendJson(res, 200, { tracks, total, scanning: ctx.library.isScanning });
    return true;
  }

  if (method === 'POST' && pathname === '/api/library/scan') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    if (!session.isAdmin && !ctx.room.getSettings().partyMode) {
      sendError(res, 403, ErrorCodes.FORBIDDEN, 'Admin access required to rescan library');
      return true;
    }
    const tracks = ctx.library.scan();
    ctx.room.updateSettings({}); // trigger room_state broadcast with updated track count
    sendJson(res, 200, { tracks, total: tracks.length, scanning: false });
    return true;
  }

  if (method === 'GET' && pathname === '/api/youtube/search') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    if (!ctx.probe.hasYtDlp) {
      sendError(
        res,
        503,
        ErrorCodes.YOUTUBE_UNAVAILABLE,
        'YouTube search unavailable: yt-dlp is not installed on this host.',
      );
      return true;
    }
    const rawQuery = (url.searchParams.get('q') ?? '').trim();
    const useKaraokeSuffix = url.searchParams.get('karaoke') !== '0';
    if (!rawQuery) {
      sendJson(res, 200, { results: [], query: '', karaokeSuffixApplied: useKaraokeSuffix });
      return true;
    }
    const alreadyHas = /\bkaraoke\b/i.test(rawQuery);
    const effectiveQuery = useKaraokeSuffix && !alreadyHas ? `${rawQuery} ${DEFAULT_KARAOKE_SUFFIX}` : rawQuery;
    try {
      const results = await ctx.youtube.search(effectiveQuery, 12);
      sendJson(res, 200, {
        results,
        query: effectiveQuery,
        karaokeSuffixApplied: useKaraokeSuffix && !alreadyHas,
      });
    } catch {
      sendError(res, 502, ErrorCodes.YOUTUBE_UNAVAILABLE, 'YouTube search failed. Try again shortly.');
    }
    return true;
  }

  if (method === 'GET' && pathname === '/api/history') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    sendJson(res, 200, ctx.room.getHistory());
    return true;
  }

  if (method === 'GET' && pathname === '/api/cache') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    sendJson(res, 200, ctx.youtube.getCacheStatus());
    return true;
  }

  if (method === 'DELETE' && pathname === '/api/cache') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    if (!session.isAdmin) {
      sendError(res, 403, ErrorCodes.FORBIDDEN, 'Admin access required to clear cache');
      return true;
    }
    const removed = ctx.youtube.clearCache();
    sendJson(res, 200, { removed, status: ctx.youtube.getCacheStatus() });
    return true;
  }

  if (method === 'DELETE' && pathname.startsWith('/api/cache/')) {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    if (!session.isAdmin) {
      sendError(res, 403, ErrorCodes.FORBIDDEN, 'Admin access required to manage cache');
      return true;
    }
    const videoId = decodeURIComponent(pathname.slice('/api/cache/'.length));
    const removed = ctx.youtube.deleteCached(videoId);
    sendJson(res, 200, { removed, status: ctx.youtube.getCacheStatus() });
    return true;
  }

  if (method === 'POST' && pathname.startsWith('/api/cache/')) {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    if (!ctx.probe.hasYtDlp) {
      sendError(res, 503, ErrorCodes.YOUTUBE_UNAVAILABLE, 'yt-dlp is not installed on this host');
      return true;
    }
    const videoId = decodeURIComponent(pathname.slice('/api/cache/'.length)).replace(/^yt_/, '');
    try {
      const resolved = await ctx.youtube.resolve(videoId, true);
      ctx.room.setResolveStatus(`yt_${videoId}`, 'ready', Boolean(resolved.cachedPath));
      sendJson(res, 200, { cached: Boolean(resolved.cachedPath), status: ctx.youtube.getCacheStatus() });
    } catch {
      sendError(res, 502, ErrorCodes.STREAM_FAILED, 'Failed to cache YouTube track');
    }
    return true;
  }

  if ((method === 'GET' || method === 'HEAD') && pathname.startsWith('/api/media/')) {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Valid session token required');
      return true;
    }
    const trackId = decodeURIComponent(pathname.slice('/api/media/'.length));
    const pitch = clampPitch(Number(url.searchParams.get('pitch') ?? '0'));
    const seekSec = Number(url.searchParams.get('seek') ?? '0');
    const rawVocal = url.searchParams.get('vocal');
    const vocal: VocalChannelMode =
      rawVocal === 'left' || rawVocal === 'right' ? rawVocal : 'both';
    const needsFfmpeg =
      (pitch !== 0 && ctx.probe.hasRubberband) || (vocal !== 'both' && ctx.probe.hasFfmpeg);

    if (trackId.startsWith('loc_')) {
      const track = ctx.library.getTrackById(trackId);
      if (!track) {
        sendError(res, 404, ErrorCodes.NOT_FOUND, 'Local track not found');
        return true;
      }
      if (needsFfmpeg) {
        streamWithFfmpegPitch(req, res, track.absolutePath, pitch, seekSec, vocal);
      } else {
        streamLocalFile(req, res, track.absolutePath);
      }
      return true;
    }

    if (trackId.startsWith('yt_')) {
      const videoId = trackId.slice(3);
      try {
        const resolved = await ctx.youtube.resolve(videoId);
        if (resolved.cachedPath) {
          if (needsFfmpeg) {
            streamWithFfmpegPitch(req, res, resolved.cachedPath, pitch, seekSec, vocal);
          } else {
            streamLocalFile(req, res, resolved.cachedPath);
          }
          return true;
        }
        if (resolved.streamUrl) {
          if (needsFfmpeg) {
            streamWithFfmpegPitch(req, res, resolved.streamUrl, pitch, seekSec, vocal);
          } else {
            proxyRemoteMedia(req, res, resolved.streamUrl);
          }
          return true;
        }
      } catch (err) {
        ctx.room.setResolveStatus(trackId, 'failed', false, String(err));
        sendError(res, 502, ErrorCodes.STREAM_FAILED, 'Could not resolve YouTube stream');
        return true;
      }
    }

    sendError(res, 404, ErrorCodes.NOT_FOUND, 'Media item not found');
    return true;
  }

  return false;
}
