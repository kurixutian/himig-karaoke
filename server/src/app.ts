import http from 'node:http';
import { PROTOCOL_VERSION, type ServerInfo } from '@himig-karaoke/shared';
import { buildCapabilities, probeTools, type ProbeResult } from './capabilities.js';
import type { ServerConfig } from './config.js';
import type { AppContext } from './context.js';
import { LocalLibrary } from './library.js';
import { listSiteLocalInterfaces, selectPreferredIp } from './network.js';
import { PairingManager } from './pairing.js';
import { RoomStateManager } from './roomState.js';
import { routeRequest } from './router.js';
import { SseHub } from './sseHub.js';
import { YouTubeService, type ExecRunner } from './youtube.js';

export interface KaraokeAppInstance {
  server: http.Server;
  ctx: AppContext;
  start: () => Promise<{ port: number; hostUrl: string; remoteQrUrl: string; roomCode: string }>;
  stop: () => Promise<void>;
}

export async function createKaraokeApp(
  config: ServerConfig,
  overrides?: {
    probe?: ProbeResult;
    ytRunner?: ExecRunner;
    roomCode?: string;
    pairingToken?: string;
  },
): Promise<KaraokeAppInstance> {
  const probe = overrides?.probe ?? (await probeTools());
  const interfaces = listSiteLocalInterfaces();
  let selectedIp = selectPreferredIp(interfaces, config.bindIp);
  let boundPort = config.port;

  const library = new LocalLibrary(config.mediaDir, config.dataDir);
  library.scan();

  const pairing = new PairingManager({
    adminPin: config.adminPin,
    roomCode: overrides?.roomCode,
    pairingToken: overrides?.pairingToken,
  });

  const youtube = new YouTubeService({
    cacheDir: config.cacheDir,
    maxCacheBytes: config.maxCacheBytes,
    hasYtDlp: probe.hasYtDlp,
    hasFfmpeg: probe.hasFfmpeg,
    cachePolicy: config.cachePolicy,
    runner: overrides?.ytRunner,
  });

  const sse = new SseHub();

  const getHostUrl = () => `http://${selectedIp}:${boundPort}`;
  const getRemoteQrUrl = () =>
    `${getHostUrl()}/remote?code=${encodeURIComponent(pairing.roomCode)}&t=${encodeURIComponent(pairing.pairingToken)}`;

  const getCapabilities = () =>
    buildCapabilities(probe, library.count, room.getSettings().cachePolicy !== 'off');

  let room!: RoomStateManager;

  const preResolveTrack = (trackId: string): void => {
    if (!trackId.startsWith('yt_') || !probe.hasYtDlp) return;
    const videoId = trackId.slice(3);
    room.setResolveStatus(trackId, 'resolving');
    youtube
      .resolve(videoId)
      .then((res) => {
        room.setResolveStatus(trackId, 'ready', Boolean(res.cachedPath));
      })
      .catch((err) => {
        room.setResolveStatus(trackId, 'failed', false, String(err));
      });
  };

  room = new RoomStateManager({
    roomCode: pairing.roomCode,
    initialSettings: {
      partyMode: config.partyMode,
      adminPinEnabled: pairing.hasAdminPin,
      cachePolicy: config.cachePolicy,
      fairRotation: false,
      maxSongsPerGuest: 0,
      showSplashClock: true,
      hideSplashUrl: false,
    },
    callbacks: {
      onStateChange: (state) => sse.broadcast({ type: 'room_state', data: state }),
      onTick: (pb) =>
        sse.broadcast({
          type: 'playback_tick',
          data: {
            itemId: pb.currentItem?.itemId ?? null,
            isPlaying: pb.isPlaying,
            positionSec: pb.positionSec,
            durationSec: pb.durationSec,
            updatedAt: pb.updatedAt,
          },
        }),
      onNotice: (notice) => sse.broadcast({ type: 'notice', data: notice }),
      onReaction: (reaction) => sse.broadcast({ type: 'reaction', data: reaction }),
      onScoreCard: (scoreCard) => sse.broadcast({ type: 'score_card', data: scoreCard }),
      onPreResolve: (item) => preResolveTrack(item.trackId),
      getConnectedClients: () => Math.max(sse.clientCount, pairing.activeSessionCount),
      getCapabilities,
      getHostUrl,
      getRemoteQrUrl,
    },
  });

  const buildServerInfo = (): ServerInfo => ({
    appName: config.appName,
    protocolVersion: PROTOCOL_VERSION,
    hostUrl: getHostUrl(),
    selectedIp,
    port: boundPort,
    interfaces,
    capabilities: getCapabilities(),
    adminPinEnabled: pairing.hasAdminPin,
    partyMode: room.getSettings().partyMode,
    fairRotation: room.getSettings().fairRotation,
  });

  const ctx: AppContext = {
    config,
    probe,
    library,
    pairing,
    youtube,
    room,
    sse,
    interfaces,
    getSelectedIp: () => selectedIp,
    setSelectedIp: (ip: string) => {
      selectedIp = selectPreferredIp(interfaces, ip);
    },
    getPort: () => boundPort,
    getHostUrl,
    getRemoteQrUrl,
    buildServerInfo,
    preResolveTrack,
  };

  const server = http.createServer((req, res) => {
    void routeRequest(ctx, req, res);
  });

  const bindOnce = (portToTry: number): Promise<number> =>
    new Promise((resolve, reject) => {
      const onError = (err: NodeJS.ErrnoException) => {
        server.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        server.off('error', onError);
        const addr = server.address();
        resolve(typeof addr === 'object' && addr ? addr.port : portToTry);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(portToTry, '0.0.0.0');
    });

  return {
    server,
    ctx,
    start: async () => {
      sse.start();
      try {
        boundPort = await bindOnce(config.port);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === 'EADDRINUSE' && config.port !== 0) {
          boundPort = await bindOnce(0);
        } else {
          throw err;
        }
      }
      return {
        port: boundPort,
        hostUrl: getHostUrl(),
        remoteQrUrl: getRemoteQrUrl(),
        roomCode: pairing.roomCode,
      };
    },
    stop: async () => {
      sse.stop();
      await new Promise<void>((resolve) => {
        if (!server.listening) {
          resolve();
          return;
        }
        server.close(() => resolve());
      });
    },
  };
}
