import type { NetworkInterfaceInfo, ServerInfo } from '@himig-karaoke/shared';
import type { ProbeResult } from './capabilities.js';
import type { ServerConfig } from './config.js';
import type { LocalLibrary } from './library.js';
import type { PairingManager } from './pairing.js';
import type { RoomStateManager } from './roomState.js';
import type { SseHub } from './sseHub.js';
import type { YouTubeService } from './youtube.js';

export interface AppContext {
  config: ServerConfig;
  probe: ProbeResult;
  library: LocalLibrary;
  pairing: PairingManager;
  youtube: YouTubeService;
  room: RoomStateManager;
  sse: SseHub;
  interfaces: NetworkInterfaceInfo[];
  getSelectedIp: () => string;
  setSelectedIp: (ip: string) => void;
  getPort: () => number;
  getHostUrl: () => string;
  getRemoteQrUrl: () => string;
  buildServerInfo: () => ServerInfo;
  preResolveTrack: (trackId: string) => void;
}
