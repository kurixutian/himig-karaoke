import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  ErrorCodes,
  type AdminUnlockRequest,
  type KickClientRequest,
  type PairRequest,
  type UpdateSettingsRequest,
} from '@himig-karaoke/shared';
import type { AppContext } from '../context.js';
import { extractSessionToken, readJsonBody, sendError, sendJson } from '../httpHelpers.js';
import { isLoopbackAddress } from '../network.js';

export async function handlePairingRoutes(
  ctx: AppContext,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  clientIp: string,
): Promise<boolean> {
  const { pathname } = url;
  const method = req.method ?? 'GET';

  if (method === 'GET' && pathname === '/api/info') {
    sendJson(res, 200, ctx.buildServerInfo());
    return true;
  }

  if (method === 'POST' && pathname === '/api/pair') {
    let body: PairRequest;
    try {
      body = await readJsonBody<PairRequest>(req);
    } catch {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Invalid JSON body');
      return true;
    }

    // Localhost auto-pairs cleanly when neither code nor token is provided
    if (!body.code && !body.token && isLoopbackAddress(clientIp)) {
      const session = ctx.pairing.createLocalHostSession(clientIp, body.singerName ?? 'Host Screen');
      sendJson(res, 200, {
        sessionToken: session.token,
        clientId: session.clientId,
        singerName: session.singerName,
        isAdmin: true,
        isLocalhost: true,
        roomState: ctx.room.getSnapshot(),
      });
      return true;
    }

    const result = ctx.pairing.pair({
      code: body.code,
      token: body.token,
      singerName: body.singerName,
      rawIp: clientIp,
    });
    if (!result.ok) {
      if (result.reason === 'rate_limited') {
        sendError(res, 429, ErrorCodes.RATE_LIMITED, 'Too many pairing attempts. Wait a minute.');
      } else if (result.reason === 'banned') {
        sendError(res, 403, ErrorCodes.FORBIDDEN, 'This device has been blocked by the host.');
      } else {
        sendError(res, 401, ErrorCodes.INVALID_CODE, 'Invalid room code or pairing token.');
      }
      return true;
    }

    sendJson(res, 200, {
      sessionToken: result.session.token,
      clientId: result.session.clientId,
      singerName: result.session.singerName,
      isAdmin: result.session.isAdmin,
      isLocalhost: result.session.isLocalhost,
      roomState: ctx.room.getSnapshot(),
    });
    return true;
  }

  if (method === 'POST' && pathname === '/api/admin/unlock') {
    const token = extractSessionToken(req, url);
    const session = ctx.pairing.verifySession(token, clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    let body: AdminUnlockRequest;
    try {
      body = await readJsonBody<AdminUnlockRequest>(req);
    } catch {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Invalid JSON body');
      return true;
    }
    if (!ctx.pairing.hasAdminPin && !session.isLocalhost) {
      sendError(res, 403, ErrorCodes.FORBIDDEN, 'No Admin PIN configured on host');
      return true;
    }
    if (!ctx.pairing.unlockAdmin(session.token, body.pin ?? '')) {
      sendError(res, 401, ErrorCodes.INVALID_PIN, 'Incorrect Admin PIN');
      return true;
    }
    sendJson(res, 200, { isAdmin: true });
    return true;
  }

  if (method === 'PATCH' && pathname === '/api/admin/settings') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    if (!session.isAdmin) {
      sendError(res, 403, ErrorCodes.FORBIDDEN, 'Admin access required');
      return true;
    }
    let body: UpdateSettingsRequest;
    try {
      body = await readJsonBody<UpdateSettingsRequest>(req);
    } catch {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Invalid JSON body');
      return true;
    }

    const patch: Record<string, unknown> = {};
    if (typeof body.partyMode === 'boolean') patch.partyMode = body.partyMode;
    if (typeof body.fairRotation === 'boolean') patch.fairRotation = body.fairRotation;
    if (body.cachePolicy === 'off' || body.cachePolicy === 'on_demand' || body.cachePolicy === 'auto') {
      patch.cachePolicy = body.cachePolicy;
      ctx.youtube.setCachePolicy(body.cachePolicy);
    }
    if (typeof body.showSplashClock === 'boolean') patch.showSplashClock = body.showSplashClock;
    if (typeof body.hideSplashUrl === 'boolean') patch.hideSplashUrl = body.hideSplashUrl;
    if (typeof body.maxSongsPerGuest === 'number' && Number.isFinite(body.maxSongsPerGuest)) {
      patch.maxSongsPerGuest = Math.max(0, Math.min(50, Math.round(body.maxSongsPerGuest)));
    }
    if (body.adminPin !== undefined) {
      ctx.pairing.setAdminPin(body.adminPin);
      patch.adminPinEnabled = ctx.pairing.hasAdminPin;
    }
    if (typeof body.selectedIp === 'string' && body.selectedIp.trim()) {
      ctx.setSelectedIp(body.selectedIp.trim());
    }
    ctx.room.updateSettings(patch);
    sendJson(res, 200, ctx.room.getSnapshot());
    return true;
  }

  if (method === 'GET' && pathname === '/api/admin/clients') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    if (!session.isAdmin) {
      sendError(res, 403, ErrorCodes.FORBIDDEN, 'Admin access required');
      return true;
    }
    sendJson(res, 200, { clients: ctx.pairing.listClients() });
    return true;
  }

  if (method === 'POST' && pathname === '/api/admin/kick') {
    const session = ctx.pairing.verifySession(extractSessionToken(req, url), clientIp);
    if (!session) {
      sendError(res, 401, ErrorCodes.UNAUTHORIZED, 'Pair your device first');
      return true;
    }
    if (!session.isAdmin) {
      sendError(res, 403, ErrorCodes.FORBIDDEN, 'Admin access required');
      return true;
    }
    let body: KickClientRequest;
    try {
      body = await readJsonBody<KickClientRequest>(req);
    } catch {
      sendError(res, 400, ErrorCodes.INVALID_INPUT, 'Invalid JSON body');
      return true;
    }
    const kicked = ctx.pairing.kickClient(body.clientId ?? '', Boolean(body.banIp));
    if (!kicked) {
      sendError(res, 404, ErrorCodes.NOT_FOUND, 'Client not found or cannot kick host');
      return true;
    }
    ctx.sse.disconnectClient(kicked.clientId);
    ctx.room.releasePlayer(kicked.clientId);
    sendJson(res, 200, { kicked: true, clientId: kicked.clientId });
    return true;
  }

  return false;
}
