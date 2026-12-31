import { useEffect, useState } from 'react';
import { MATERIAL_THEMES, type MaterialTheme } from '../../hooks/useTheme';
import type { StandaloneRole } from '../../hooks/useStandaloneRoom';
import { IconCheck, IconExternal, IconQr, IconUsers } from '../Icons';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { getRejoinableRoomCode, isRoomActive } from '../../lib/p2pPeers';
import { loadLastRoomCode } from '../../lib/storage';
import { ANIMAL_AVATARS } from '../../lib/userIdentity';
import { RoomGovernanceControls } from './RoomGovernanceControls';

interface RoomGuest {
  uid: string;
  name: string;
  avatarId?: string;
  joinedAt: number;
}

interface RoomHostPanelProps {
  roomCode: string;
  qrUrl: string;
  role: StandaloneRole;
  peerStatus: string;
  peerConnected?: boolean;
  connectedPeers: number;
  queueLength: number;
  hasCurrent: boolean;
  partyMode: boolean;
  roomLocked?: boolean;
  guests?: RoomGuest[];
  maxSongsPerGuest: number | null;
  maxGuests: number | null;
  allowMultipleReserves: boolean;
  autoPlayNext?: boolean;
  qrDataUrl: string;
  joinCodeInput: string;
  rejoinRoomCode?: string;
  theme: MaterialTheme;
  amoled: boolean;
  onJoinCodeInputChange: (val: string) => void;
  onJoinRoom: (code: string) => void;
  onRetryConnection?: () => void;
  onTogglePartyMode: (enabled: boolean) => void;
  onToggleRoomLock?: (locked: boolean) => void;
  onKickGuest?: (uid: string) => void;
  onGovernanceChange: (values: { maxSongsPerGuest?: number | null; maxGuests?: number | null; allowMultipleReserves?: boolean; autoPlayNext?: boolean }) => void;
  onSwitchToHost: () => void;
  onLeaveRoom: () => void;
  onOpenScanner: () => void;
  onOpenOnboarding: () => void;
  onOpenSupport: () => void;
  onOpenAdBlocker?: () => void;
  onThemeChange: (theme: MaterialTheme) => void;
  onAmoledChange: (enabled: boolean) => void;
  onNotify: (msg: string) => void;
}

export function RoomHostPanel({
  roomCode,
  qrUrl,
  role,
  peerStatus,
  peerConnected,
  connectedPeers,
  queueLength,
  hasCurrent,
  partyMode,
  roomLocked = false,
  guests,
  maxSongsPerGuest,
  maxGuests,
  allowMultipleReserves,
  autoPlayNext = true,
  qrDataUrl,
  joinCodeInput,
  rejoinRoomCode,
  theme,
  amoled,
  onJoinCodeInputChange,
  onJoinRoom,
  onRetryConnection,
  onTogglePartyMode,
  onToggleRoomLock,
  onKickGuest,
  onGovernanceChange,
  onSwitchToHost,
  onLeaveRoom,
  onOpenScanner,
  onOpenOnboarding,
  onOpenSupport,
  onOpenAdBlocker,
  onThemeChange,
  onAmoledChange,
  onNotify,
}: RoomHostPanelProps) {
  const [copied, setCopied] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [lastRoom, setLastRoom] = useState('');
  useEffect(() => {
    if (role !== 'none' || rejoinRoomCode !== undefined) return;
    let live = true;
    try {
      const stored = loadLastRoomCode();
      void getRejoinableRoomCode(stored, isRoomActive).then((code) => { if (live) setLastRoom(code); });
    } catch { /* storage unavailable */ }
    return () => { live = false; };
  }, [role, rejoinRoomCode]);
  const activeRejoinCode = rejoinRoomCode ?? lastRoom;

  const needsLeaveConfirm = role === 'host' && (connectedPeers > 0 || queueLength > 0 || hasCurrent);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      onNotify(`Copied room code ${roomCode}`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify(`Room code: ${roomCode}`);
    }
  };

  const handleShareInvite = async () => {
    const text = `Join my Himig Karaoke room (${roomCode})`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Himig Karaoke', text, url: qrUrl });
        return;
      } catch {
        // user dismissed or share unsupported; fall back to copy
      }
    }
    try {
      await navigator.clipboard.writeText(qrUrl);
      onNotify('Invite link copied to clipboard.');
    } catch {
      onNotify(`Share code: ${roomCode}`);
    }
  };

  return (
    <div className="host-sections">
      <section className="host-room-banner" aria-label="This Room">
        <div className="host-room-info">
          <div className="host-room-title-row">
            <strong className="tabular">Room {roomCode}</strong>
            <span className="pill-badge ok">
              {role === 'host' ? 'Host Mode' : role === 'remote' ? 'Guest Mode' : 'No Room'}
            </span>
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
            {role === 'host' ? (connectedPeers === 0 ? 'Solo' : `${connectedPeers} in room`) : peerStatus}
          </div>
          <div className="host-room-actions">
            <button type="button" style={{ minHeight: 36, padding: '0 0.95rem', fontSize: '0.82rem' }} onClick={() => void handleCopyCode()}>
              {copied ? <IconCheck size={14} /> : null}
              {copied ? 'Copied' : 'Copy Code'}
            </button>
            <button type="button" style={{ minHeight: 36, padding: '0 0.95rem', fontSize: '0.82rem' }} onClick={() => void handleShareInvite()}>
              <IconExternal size={14} /> Share Invite
            </button>
          </div>
        </div>

        {qrDataUrl && (
          <div className="host-qr-plinth">
            <img src={qrDataUrl} alt={`QR code for room ${roomCode}`} />
          </div>
        )}
      </section>

      {role === 'host' && (
        <section className="host-section-group" aria-label="Room Rules">
          <span className="micro-label">Room Rules</span>
          <div className="host-panel-list">
            <div className="admin-row">
              <div>
                <strong>Party Mode</strong>
                <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                  {partyMode ? 'All guests can edit & skip' : 'Guests manage only their own songs'}
                </div>
              </div>
              <button
                type="button"
                className="toggle-switch"
                aria-pressed={partyMode}
                aria-label="Toggle Party Mode"
                onClick={() => onTogglePartyMode(!partyMode)}
              />
            </div>
            {onToggleRoomLock && (
              <div className="admin-row">
                <div>
                  <strong>Lock Room</strong>
                  <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                    {roomLocked ? 'Block new guests from joining' : 'Anyone with the code can join'}
                  </div>
                </div>
                <button
                  type="button"
                  className="toggle-switch"
                  aria-pressed={roomLocked}
                  aria-label="Toggle Lock Room"
                  onClick={() => onToggleRoomLock(!roomLocked)}
                />
              </div>
            )}
            <RoomGovernanceControls
              maxSongsPerGuest={maxSongsPerGuest}
              maxGuests={maxGuests}
              allowMultipleReserves={allowMultipleReserves}
              autoPlayNext={autoPlayNext}
              onChange={onGovernanceChange}
            />
          </div>
        </section>
      )}

      {role === 'host' && guests && guests.length > 0 && (
        <section className="host-section-group" aria-label="Guests in Room">
          <span className="micro-label tabular">Guests ({guests.length})</span>
          <div className="host-panel-list">
            {guests.map((g) => {
              const emoji = ANIMAL_AVATARS.find((a) => a.id === g.avatarId)?.emoji ?? '🎤';
              return (
                <div className="admin-row guest-list-row" key={g.uid}>
                  <span className="guest-list-identity">
                    <span className="guest-list-avatar" aria-hidden="true">{emoji}</span>
                    <span className="guest-list-name">{g.name || 'Guest'}</span>
                  </span>
                  {onKickGuest && (
                    <button
                      type="button"
                      className="guest-kick-btn"
                      onClick={() => onKickGuest(g.uid)}
                    >
                      Remove
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="host-section-group" aria-label="Switch Room">
        <span className="micro-label">Switch Room</span>
        <div className="host-panel-list">
          <div style={{ padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            {activeRejoinCode && (
              <button type="button" className="primary" onClick={() => onJoinRoom(activeRejoinCode)}>
                Rejoin Room {activeRejoinCode}
              </button>
            )}
            <div className="search-controls">
              <input
                type="text"
                placeholder="Enter 5-char room code"
                maxLength={6}
                value={joinCodeInput}
                onChange={(e) => onJoinCodeInputChange(e.target.value.toUpperCase())}
              />
              <button
                type="button"
                className="primary"
                disabled={joinCodeInput.trim().length < 4}
                onClick={() => onJoinRoom(joinCodeInput)}
              >
                Join
              </button>
            </div>
            <button type="button" className="tonal" onClick={onOpenScanner}>
              <IconQr size={16} /> Scan QR Code
            </button>
            {role === 'none' && (
              <button type="button" className="primary" onClick={onOpenOnboarding}>
                Host or Join a Room
              </button>
            )}
          </div>
        </div>
      </section>

      <section className="host-section-group" aria-label="Appearance">
        <span className="micro-label">Appearance</span>
        <div className="host-panel-list">
          <div style={{ padding: '0.75rem 0.85rem' }}>
            <div className="theme-segmented" role="group" aria-label="Color theme">
              {MATERIAL_THEMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={theme === t.id ? 'active' : ''}
                  aria-pressed={theme === t.id}
                  onClick={() => onThemeChange(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="admin-row">
            <div>
              <strong>Pure AMOLED Black</strong>
              <div style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                True #000000 background for OLED phones &amp; TVs
              </div>
            </div>
            <button
              type="button"
              className="toggle-switch"
              aria-pressed={amoled}
              aria-label="Toggle Pure AMOLED Black"
              onClick={() => onAmoledChange(!amoled)}
            />
          </div>

          <div className="host-utility-row">
            <button type="button" onClick={onOpenOnboarding}>First-Time Guide</button>
            {onOpenAdBlocker && (
              <button type="button" onClick={onOpenAdBlocker}>Ad-Blocker Guide</button>
            )}
            <button type="button" onClick={onOpenSupport}>About &amp; Support</button>
          </div>
        </div>
      </section>

      {role !== 'none' && (
        <div className="host-section-group">
          {role === 'remote' && onRetryConnection && peerConnected === false && (
            <button type="button" className="tonal" onClick={onRetryConnection}>
              Retry Connection
            </button>
          )}
          {role === 'remote' && (
            <button type="button" onClick={onSwitchToHost}>
              <IconUsers size={15} /> Switch to Host
            </button>
          )}
          <button
            type="button"
            className="danger-banner-btn"
            onClick={() => (needsLeaveConfirm ? setConfirmLeave(true) : onLeaveRoom())}
          >
            Leave Room
          </button>
        </div>
      )}

      <ConfirmDialog
        open={confirmLeave}
        title="Close active host room?"
        message="You have an active session or queued songs. Leaving will disconnect guests and clear this room."
        confirmLabel="Leave Room"
        onCancel={() => setConfirmLeave(false)}
        onConfirm={() => {
          setConfirmLeave(false);
          onLeaveRoom();
        }}
      />
    </div>
  );
}
