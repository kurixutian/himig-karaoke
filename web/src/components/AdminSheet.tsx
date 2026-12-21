import { useEffect, useState, type FormEvent } from 'react';
import type { CacheStatusResponse, ClientSummary, RoomState, ServerInfo } from '@himig-karaoke/shared';
import { api } from '../lib/api';

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

interface AdminSheetProps {
  token: string;
  isAdmin: boolean;
  roomState: RoomState;
  serverInfo: ServerInfo | null;
  onUnlocked: () => void;
  onStateUpdate: (next: RoomState) => void;
}

export function AdminSheet({
  token,
  isAdmin,
  roomState,
  serverInfo,
  onUnlocked,
  onStateUpdate,
}: AdminSheetProps) {
  const [pin, setPin] = useState('');
  const [newAdminPin, setNewAdminPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [cache, setCache] = useState<CacheStatusResponse | null>(null);
  const [scanning, setScanning] = useState(false);

  const loadClients = async () => {
    if (!isAdmin) return;
    try {
      const [clientsRes, cacheRes] = await Promise.all([api.clients(token), api.cacheStatus(token)]);
      setClients(clientsRes.clients);
      setCache(cacheRes);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadClients();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, roomState.connectedClients]);

  const handleUnlock = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.unlockAdmin(token, pin);
      setPin('');
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unlock failed');
    }
  };

  const handleToggle = async (patch: Record<string, unknown>) => {
    setError(null);
    try {
      const next = await api.updateSettings(token, patch);
      onStateUpdate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  };

  const handleRescan = async () => {
    setScanning(true);
    try {
      await api.scanLibrary(token);
      const next = await api.state(token);
      onStateUpdate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scan failed');
    } finally {
      setScanning(false);
    }
  };

  const handleKick = async (clientId: string, banIp: boolean) => {
    try {
      await api.kickClient(token, clientId, banIp);
      await loadClients();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kick failed');
    }
  };

  return (
    <div className="card">
      <div className="admin-row">
        <div>
          <strong>Host Capabilities</strong>
          <div className="track-sub">
            yt-dlp: {roomState.capabilities.youtube ? 'on' : 'off'} · ffmpeg:{' '}
            {roomState.capabilities.ffmpeg ? 'on' : 'off'} · pitch:{' '}
            {roomState.capabilities.pitchShift ? 'on' : 'off'}
          </div>
        </div>
        <span className={`pill-badge ${isAdmin ? 'ok' : ''}`}>{isAdmin ? 'Admin' : 'Guest'}</span>
      </div>

      {!isAdmin && (
        <form onSubmit={(e) => void handleUnlock(e)} className="search-controls">
          <input
            type="password"
            placeholder={roomState.settings.adminPinEnabled ? 'Enter Admin PIN' : 'Host-only admin (no PIN set)'}
            disabled={!roomState.settings.adminPinEnabled}
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
          <button
            type="submit"
            className="primary"
            disabled={!roomState.settings.adminPinEnabled || !pin.trim()}
          >
            Unlock
          </button>
        </form>
      )}

      {isAdmin && (
        <>
          <div className="admin-row">
            <div>
              <strong>Party Mode</strong>
              <div className="track-sub">Let all paired guests pause, skip, and reorder</div>
            </div>
            <button
              type="button"
              className={roomState.settings.partyMode ? 'primary' : ''}
              onClick={() => void handleToggle({ partyMode: !roomState.settings.partyMode })}
            >
              {roomState.settings.partyMode ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="admin-row">
            <div>
              <strong>Fair Rotation</strong>
              <div className="track-sub">Interleave singers round-robin automatically</div>
            </div>
            <button
              type="button"
              className={roomState.settings.fairRotation ? 'primary' : ''}
              onClick={() => void handleToggle({ fairRotation: !roomState.settings.fairRotation })}
            >
              {roomState.settings.fairRotation ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="admin-row">
            <div>
              <strong>Max Songs / Guest</strong>
              <div className="track-sub">0 = unlimited</div>
            </div>
            <select
              value={String(roomState.settings.maxSongsPerGuest)}
              style={{ width: 'auto' }}
              onChange={(e) => void handleToggle({ maxSongsPerGuest: Number(e.target.value) })}
            >
              {[0, 1, 2, 3, 5, 10].map((n) => (
                <option key={n} value={String(n)}>{n === 0 ? 'Unlimited' : `${n} songs`}</option>
              ))}
            </select>
          </div>

          <div className="admin-row">
            <strong>Admin PIN</strong>
            <div className="track-actions">
              <input
                type="password"
                placeholder="New PIN"
                value={newAdminPin}
                style={{ width: '110px' }}
                onChange={(e) => setNewAdminPin(e.target.value)}
              />
              <button
                type="button"
                disabled={!newAdminPin.trim()}
                onClick={async () => {
                  await handleToggle({ adminPin: newAdminPin.trim() });
                  setNewAdminPin('');
                }}
              >
                Save
              </button>
              {roomState.settings.adminPinEnabled && (
                <button type="button" onClick={() => void handleToggle({ adminPin: null })}>
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="admin-row">
            <div>
              <strong>Splash Screen</strong>
              <div className="track-sub">Toggle clock or URL display on /tv</div>
            </div>
            <div className="track-actions">
              <button
                type="button"
                className={roomState.settings.showSplashClock ? 'primary' : ''}
                onClick={() => void handleToggle({ showSplashClock: !roomState.settings.showSplashClock })}
              >
                Clock
              </button>
              <button
                type="button"
                className={!roomState.settings.hideSplashUrl ? 'primary' : ''}
                onClick={() => void handleToggle({ hideSplashUrl: !roomState.settings.hideSplashUrl })}
              >
                URL
              </button>
            </div>
          </div>

          <div className="admin-row">
            <div>
              <strong>Offline YouTube Cache</strong>
              <div className="track-sub">
                {cache
                  ? `${formatBytes(cache.totalBytes)} / ${formatBytes(cache.maxBytes)} (${cache.items.length} files)`
                  : 'Loading cache...'}
              </div>
            </div>
            <select
              value={roomState.settings.cachePolicy}
              style={{ width: 'auto' }}
              onChange={(e) => void handleToggle({ cachePolicy: e.target.value })}
            >
              <option value="off">Off</option>
              <option value="on_demand">On demand</option>
              <option value="auto">Auto-cache</option>
            </select>
          </div>
          {cache && (
            <div>
              <div className="cache-bar">
                <div
                  className="cache-bar-fill"
                  style={{ width: `${Math.min(100, cache.maxBytes > 0 ? (cache.totalBytes / cache.maxBytes) * 100 : 0)}%` }}
                />
              </div>
              {cache.items.length > 0 && (
                <div className="queue-list" style={{ marginTop: '0.45rem' }}>
                  {cache.items.slice(0, 6).map((item) => (
                    <div className="track-row" key={item.videoId}>
                      <div className="track-meta">
                        <div className="track-title">{item.videoId}</div>
                        <div className="track-sub">{formatBytes(item.sizeBytes)}</div>
                      </div>
                      <button
                        type="button"
                        className="danger"
                        onClick={async () => {
                          const res = await api.deleteCached(token, item.videoId);
                          setCache(res.status);
                        }}
                      >
                        Delete
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="danger"
                    onClick={async () => {
                      const res = await api.clearCache(token);
                      setCache(res.status);
                    }}
                  >
                    Clear All Cached Tracks
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="admin-row">
            <div>
              <strong>Local Media Library</strong>
              <div className="track-sub">{roomState.capabilities.localTrackCount} tracks indexed</div>
            </div>
            <button type="button" disabled={scanning} onClick={() => void handleRescan()}>
              {scanning ? 'Scanning...' : 'Rescan'}
            </button>
          </div>

          {serverInfo && serverInfo.interfaces.length > 1 && (
            <div className="admin-row">
              <strong>LAN Interface</strong>
              <select
                value={serverInfo.selectedIp}
                style={{ width: 'auto' }}
                onChange={(e) => void handleToggle({ selectedIp: e.target.value })}
              >
                {serverInfo.interfaces.map((iface) => (
                  <option key={`${iface.name}-${iface.address}`} value={iface.address}>
                    {iface.name} ({iface.address})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <strong style={{ fontSize: '0.9rem' }}>Connected Devices ({clients.length})</strong>
            <div className="queue-list" style={{ marginTop: '0.4rem' }}>
              {clients.map((c) => (
                <div className="track-row" key={c.clientId}>
                  <div className="track-meta">
                    <div className="track-title">
                      {c.singerName} {c.isLocalhost ? '(Host)' : c.isAdmin ? '(Admin)' : ''}
                    </div>
                    <div className="track-sub">{c.ip}</div>
                  </div>
                  {!c.isLocalhost && (
                    <div className="track-actions">
                      <button type="button" onClick={() => void handleKick(c.clientId, false)}>
                        Kick
                      </button>
                      <button
                        type="button"
                        className="danger"
                        onClick={() => void handleKick(c.clientId, true)}
                      >
                        Ban
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {error && <div className="error-text">{error}</div>}
    </div>
  );
}
