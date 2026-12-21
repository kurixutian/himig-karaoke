import type {
  AdminUnlockResponse,
  ApiErrorBody,
  CacheStatusResponse,
  ClientsResponse,
  HistoryResponse,
  LibraryResponse,
  PairRequest,
  PairResponse,
  PlayerClaimRequest,
  PlayerClaimResponse,
  PlayerCommandRequest,
  PlayerHeartbeatRequest,
  QueueAddRequest,
  QueueAddResponse,
  QueuePatchRequest,
  ReactionRequest,
  RoomState,
  ServerInfo,
  UpdateSettingsRequest,
  YouTubeSearchResponse,
} from '@himig-karaoke/shared';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  token: string | null,
  init: RequestInit = {},
): Promise<T> {
  const headers: Record<string, string> = {
    ...(init.headers as Record<string, string> | undefined),
  };
  if (init.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    let code = 'HTTP_ERROR';
    let message = res.statusText || 'Request failed';
    try {
      const parsed = (await res.json()) as ApiErrorBody;
      if (parsed?.error) {
        code = parsed.error.code;
        message = parsed.error.message;
      }
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(res.status, code, message);
  }
  return (await res.json()) as T;
}

export const api = {
  info: () => request<ServerInfo>('/api/info', null),
  pair: (body: PairRequest) =>
    request<PairResponse>('/api/pair', null, { method: 'POST', body: JSON.stringify(body) }),
  state: (token: string) => request<RoomState>('/api/state', token),
  library: (token: string, q = '') =>
    request<LibraryResponse>(`/api/library?q=${encodeURIComponent(q)}&limit=100`, token),
  scanLibrary: (token: string) =>
    request<LibraryResponse>('/api/library/scan', token, { method: 'POST' }),
  youtubeSearch: (token: string, q: string, karaokeSuffix: boolean) =>
    request<YouTubeSearchResponse>(
      `/api/youtube/search?q=${encodeURIComponent(q)}&karaoke=${karaokeSuffix ? '1' : '0'}`,
      token,
    ),
  queueAdd: (token: string, body: QueueAddRequest) =>
    request<QueueAddResponse>('/api/queue', token, { method: 'POST', body: JSON.stringify(body) }),
  queueRemove: (token: string, itemId: string) =>
    request<RoomState>(`/api/queue/${encodeURIComponent(itemId)}`, token, { method: 'DELETE' }),
  queuePatch: (token: string, itemId: string, body: QueuePatchRequest) =>
    request<RoomState>(`/api/queue/${encodeURIComponent(itemId)}`, token, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  queueReorder: (token: string, orderedItemIds: string[]) =>
    request<RoomState>('/api/queue/reorder', token, {
      method: 'POST',
      body: JSON.stringify({ orderedItemIds }),
    }),
  claimPlayer: (token: string, body: PlayerClaimRequest) =>
    request<PlayerClaimResponse>('/api/player/claim', token, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  releasePlayer: (token: string) =>
    request<RoomState>('/api/player/release', token, { method: 'POST' }),
  heartbeat: (token: string, body: PlayerHeartbeatRequest) =>
    request<{ ok: boolean }>('/api/player/heartbeat', token, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  command: (token: string, body: PlayerCommandRequest) =>
    request<RoomState>('/api/player/command', token, { method: 'POST', body: JSON.stringify(body) }),
  reaction: (token: string, body: ReactionRequest) =>
    request('/api/reaction', token, { method: 'POST', body: JSON.stringify(body) }),
  unlockAdmin: (token: string, pin: string) =>
    request<AdminUnlockResponse>('/api/admin/unlock', token, {
      method: 'POST',
      body: JSON.stringify({ pin }),
    }),
  updateSettings: (token: string, body: UpdateSettingsRequest) =>
    request<RoomState>('/api/admin/settings', token, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  clients: (token: string) => request<ClientsResponse>('/api/admin/clients', token),
  kickClient: (token: string, clientId: string, banIp = false) =>
    request('/api/admin/kick', token, {
      method: 'POST',
      body: JSON.stringify({ clientId, banIp }),
    }),
  history: (token: string) => request<HistoryResponse>('/api/history', token),
  cacheStatus: (token: string) => request<CacheStatusResponse>('/api/cache', token),
  cacheTrack: (token: string, videoId: string) =>
    request<{ cached: boolean; status: CacheStatusResponse }>(
      `/api/cache/${encodeURIComponent(videoId)}`,
      token,
      { method: 'POST' },
    ),
  deleteCached: (token: string, videoId: string) =>
    request<{ removed: boolean; status: CacheStatusResponse }>(
      `/api/cache/${encodeURIComponent(videoId)}`,
      token,
      { method: 'DELETE' },
    ),
  clearCache: (token: string) =>
    request<{ removed: number; status: CacheStatusResponse }>('/api/cache', token, {
      method: 'DELETE',
    }),
};
