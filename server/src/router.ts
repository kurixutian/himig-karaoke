import { createReadStream, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { ErrorCodes } from '@himig-karaoke/shared';
import type { AppContext } from './context.js';
import { parseRouteUrl, sendError, setCommonHeaders } from './httpHelpers.js';
import { getMimeType, isPathInside } from './mime.js';
import { isAllowedClientAddress, normalizeIp } from './network.js';
import { handleLibraryRoutes } from './routes/libraryRoutes.js';
import { handlePairingRoutes } from './routes/pairingRoutes.js';
import { handlePlayerRoutes } from './routes/playerRoutes.js';

function serveStaticSpa(webDistDir: string, url: URL, res: ServerResponse): void {
  const rawPath = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
  const candidate = join(webDistDir, rawPath);

  if (isPathInside(webDistDir, candidate) && existsSync(candidate) && statSync(candidate).isFile()) {
    const extMime = getMimeType(candidate);
    setCommonHeaders(res);
    res.writeHead(200, {
      'Content-Type': extMime,
      'Cache-Control': rawPath.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    createReadStream(candidate).pipe(res);
    return;
  }

  const indexHtml = join(webDistDir, 'index.html');
  if (!existsSync(indexHtml)) {
    setCommonHeaders(res);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><html><body style="background:#000;color:#fff;font-family:sans-serif;padding:2rem">' +
        '<h1>Himig Karaoke</h1><p>Web bundle not built yet. Run <code>npm run build</code>.</p></body></html>',
    );
    return;
  }

  setCommonHeaders(res);
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-cache',
  });
  createReadStream(indexHtml).pipe(res);
}

export async function routeRequest(
  ctx: AppContext,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const clientIp = normalizeIp(req.socket.remoteAddress);

  if (!isAllowedClientAddress(clientIp)) {
    sendError(res, 403, ErrorCodes.FORBIDDEN_LAN_ONLY, 'LAN / localhost clients only');
    return;
  }

  const url = parseRouteUrl(req);

  if (url.pathname.startsWith('/api/')) {
    try {
      if (await handlePairingRoutes(ctx, req, res, url, clientIp)) return;
      if (await handleLibraryRoutes(ctx, req, res, url, clientIp)) return;
      if (await handlePlayerRoutes(ctx, req, res, url, clientIp)) return;
      sendError(res, 404, ErrorCodes.NOT_FOUND, `Unknown endpoint: ${url.pathname}`);
      return;
    } catch (err) {
      console.error('[HimigKaraoke] Request error:', err);
      if (!res.headersSent) {
        sendError(res, 500, ErrorCodes.INTERNAL_ERROR, 'Internal server error');
      } else if (!res.writableEnded) {
        res.end();
      }
      return;
    }
  }

  serveStaticSpa(ctx.config.webDistDir, url, res);
}
