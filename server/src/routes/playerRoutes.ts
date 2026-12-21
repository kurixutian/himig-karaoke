import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  ErrorCodes,
  isReactionKind,
  type PlayerClaimRequest,
  type PlayerCommandRequest,
  type PlayerHeartbeatRequest,
  type QueueAddRequest,
  type QueuePatchRequest,
  type QueueReorderRequest,
  type ReactionRequest,
  type VocalChannelMode,
} from '@himig-karaoke/shared';
import type { AppContext } from '../context.js';
import { extractSessionToken, readJsonBody, sendError, sendJson } from '../httpHelpers.js';

function canControlAll(ctx: AppContext, isAdmin: boolean): boolean {
  return isAdmin || ctx.room.getSettings().partyMode;
}

export async function handlePlayerRoutes(
  ctx: AppContext,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  clientIp: string,
): Promise<boolean> {
  const { pathname } = url;
  const method = req.method ?? 'GET';

  if (method === 'GET' && pathname === '/api/events') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Valid session token required');
      return true;
    }
    ctx.sse.addClient(session.clientId, res, [
      { type: 'room_state', data: ctx.room.getSnapshot() },
    ]);
    return true;
  }

  if (method === 'GET' && pathname === '/api/state') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    sendJson(res, 200, ctx.room.getSnapshot());
    return true;
  }

  if (method === 'POST' && pathname === '/api/queue') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    let body: QueueAddRequest;
    try {
      body = await readJsonBody<QueueAddRequest>(req);
    } catch {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Invalid JSON body');
      return true;
    }
    if (!body.trackId || !body.title || (body.source !== 'local' && body.source !== 'youtube')) {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Missing trackId, title, or source');
      return true;
    }

    const maxPerGuest = ctx.room.getSettings().maxSongsPerGuest;
    if (!session.isAdmin && maxPerGuest > 0) {
      const owned = ctx.room.getSnapshot().queue.filter((q) => q.ownerClientId === session.clientId).length;
      if (owned >= maxPerGuest) {
        sendError(res, 403, ErrorCodes.FORBIDDEN, `Queue limit reached (${maxPerGuest} songs per guest).`);
        return true;
      }
    }
    if (body.singerName) {
      ctx.pairing.updateSingerName(session.clientId, body.singerName);
    }
    const allowPlayNext = Boolean(body.playNext) && canControlAll(ctx, session.isAdmin);
    const item = ctx.room.addItem({ ...body, playNext: allowPlayNext }, session.clientId, session.singerName);
    if (item === 'queue_full') {
      sendError(res, 409, ErrorCodes.QUEUE_FULL, 'Queue is full');
      return true;
    }
    sendJson(res, 201, { item, roomState: ctx.room.getSnapshot() });
    return true;
  }

  if (method === 'POST' && pathname === '/api/queue/reorder') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    if (!canControlAll(ctx, session.isAdmin)) {
      sendError(res, 403, ErrorCodes.FORBIDDEN, 'Admin or Party Mode required to reorder queue');
      return true;
    }
    let body: QueueReorderRequest;
    try {
      body = await readJsonBody<QueueReorderRequest>(req);
    } catch {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Invalid JSON body');
      return true;
    }
    if (!Array.isArray(body.orderedItemIds)) {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'orderedItemIds must be an array');
      return true;
    }
    ctx.room.reorder(body.orderedItemIds);
    sendJson(res, 200, ctx.room.getSnapshot());
    return true;
  }

  if (pathname.startsWith('/api/queue/') && (method === 'DELETE' || method === 'PATCH')) {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    const itemId = decodeURIComponent(pathname.slice('/api/queue/'.length));
    const target = ctx.room.findItem(itemId);
    if (!target) {
      sendError(res, 404, ErrorCodes.NOT_FOUND, 'Queue item not found');
      return true;
    }
    const owns = target.ownerClientId === session.clientId;
    if (!owns && !canControlAll(ctx, session.isAdmin)) {
      sendError(res, 403, ErrorCodes.FORBIDDEN, 'You can only edit your own queued songs');
      return true;
    }

    if (method === 'DELETE') {
      ctx.room.removeItem(itemId);
      sendJson(res, 200, ctx.room.getSnapshot());
      return true;
    }
    let body: QueuePatchRequest;
    try {
      body = await readJsonBody<QueuePatchRequest>(req);
    } catch {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Invalid JSON body');
      return true;
    }
    ctx.room.patchItem(itemId, body);
    sendJson(res, 200, ctx.room.getSnapshot());
    return true;
  }

  if (method === 'POST' && pathname === '/api/player/claim') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    let body: PlayerClaimRequest;
    try {
      body = await readJsonBody<PlayerClaimRequest>(req);
    } catch {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Invalid JSON body');
      return true;
    }
    const kind = body.kind === 'player' ? 'player' : 'tv';
    const claimed = ctx.room.claimPlayer(
      session.clientId,
      kind,
      body.label ?? (kind === 'tv' ? 'TV Screen' : 'Phone Player'),
      Boolean(body.force),
    );
    const snap = ctx.room.getSnapshot();
    sendJson(res, 200, { claimed, activePlayer: snap.activePlayer, playback: snap.playback });
    return true;
  }

  if (method === 'POST' && pathname === '/api/player/release') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    ctx.room.releasePlayer(session.clientId);
    sendJson(res, 200, ctx.room.getSnapshot());
    return true;
  }

  if (method === 'POST' && pathname === '/api/player/heartbeat') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    let body: PlayerHeartbeatRequest;
    try {
      body = await readJsonBody<PlayerHeartbeatRequest>(req);
    } catch {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Invalid JSON body');
      return true;
    }
    ctx.room.heartbeat(session.clientId, body.positionSec, body.durationSec, body.isPlaying);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === 'POST' && pathname === '/api/player/command') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    let body: PlayerCommandRequest;
    try {
      body = await readJsonBody<PlayerCommandRequest>(req);
    } catch {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Invalid JSON body');
      return true;
    }

    const snap = ctx.room.getSnapshot();
    const isActivePlayer = snap.activePlayer?.clientId === session.clientId;
    const isOwnerOfCurrent = snap.playback.currentItem?.ownerClientId === session.clientId;
    const allowed =
      isActivePlayer ||
      isOwnerOfCurrent ||
      canControlAll(ctx, session.isAdmin);

    if (!allowed) {
      sendError(res, 403, ErrorCodes.FORBIDDEN, 'Admin, active player, or Party Mode required');
      return true;
    }

    switch (body.command) {
      case 'play': ctx.room.setPlaying(true); break;
      case 'pause': ctx.room.setPlaying(false); break;
      case 'toggle': ctx.room.setPlaying(!snap.playback.isPlaying); break;
      case 'seek': ctx.room.seek(Number(body.value ?? 0)); break;
      case 'restart': ctx.room.seek(0); break;
      case 'skip': ctx.room.skip(); break;
      case 'volume': ctx.room.setVolume(Number(body.value ?? 1)); break;
      case 'pitch': {
        const nextPitch = Number(body.value ?? 0);
        if (nextPitch !== 0 && !ctx.probe.hasRubberband) {
          sendError(res, 503, ErrorCodes.PITCH_UNAVAILABLE, 'Pitch shift requires ffmpeg with librubberband');
          return true;
        }
        ctx.room.setPitch(nextPitch);
        break;
      }
      case 'tempo': ctx.room.setTempo(Number(body.value ?? 1)); break;
      case 'vocal_channel': {
        const mode = body.value as VocalChannelMode;
        if (mode === 'both' || mode === 'left' || mode === 'right') {
          ctx.room.setVocalChannel(mode);
        }
        break;
      }
      case 'ended': ctx.room.ended(body.itemId); break;
      case 'report_error': ctx.room.reportFailure(body.itemId, body.reason); break;
      default:
        sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Unknown player command');
        return true;
    }

    sendJson(res, 200, ctx.room.getSnapshot());
    return true;
  }

  if (method === 'POST' && pathname === '/api/reaction') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    let body: ReactionRequest;
    try {
      body = await readJsonBody<ReactionRequest>(req);
    } catch {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Invalid JSON body');
      return true;
    }
    if (!isReactionKind(body.kind)) {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Invalid reaction kind');
      return true;
    }
    const evt = ctx.room.sendReaction(body.kind, body.singerName ?? session.singerName, session.clientId);
    if (evt === 'rate_limited') {
      sendError(res, 429, ErrorCodes.RATE_LIMITED, 'Easy there — wait a moment before sending another reaction');
      return true;
    }
    sendJson(res, 200, evt);
    return true;
  }

  return false;
}
