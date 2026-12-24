import { useEffect, useState } from 'react';
import { MATERIAL_THEMES, type MaterialTheme } from '../../hooks/useTheme';
import type { StandaloneRole } from '../../hooks/useStandaloneRoom';
import { IconCheck, IconExternal, IconQr, IconUsers } from '../Icons';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { isRoomActive } from '../../lib/p2pPeers';

interface RoomHostPanelProps {
  roomCode: string;
  qrUrl: string;
  role: StandaloneRole;
  peerStatus: string;
  connectedPeers: number;
  queueLength: number;
  hasCurrent: boolean;
  partyMode: boolean;
  maxSongsPerGuest: number | null;
  maxGuests: number | null;
  allowMultipleReserves: boolean;
  qrDataUrl: string;
  joinCodeInput: string;
  theme: MaterialTheme;
  amoled: boolean;
  onJoinCodeInputChange: (val: string) => void;
  onJoinRoom: (code: string) => void;
  onRetryConnection?: () => void;
  onTogglePartyMode: (enabled: boolean) => void;
  onGovernanceChange: (values: { maxSongsPerGuest?: number | null; maxGuests?: number | null; allowMultipleReserves?: boolean }) => void;
  onSwitchToHost: () => void;
  onLeaveRoom: () => void;
  onOpenScanner: () => void;
  onOpenOnboarding: () => void;
  onOpenSupport: () => void;
  onThemeChange: (theme: MaterialTheme) => void;
  onAmoledChange: (enabled: boolean) => void;
  onNotify: (msg: string) => void;
}

export function RoomHostPanel({
  roomCode,
  qrUrl,
  role,
  peerStatus,
  connectedPeers,
  queueLength,
  hasCurrent,
  partyMode,
  maxSongsPerGuest,
  maxGuests,
  allowMultipleReserves,
  qrDataUrl,
  joinCodeInput,
  theme,
  amoled,
  onJoinCodeInputChange,
  onJoinRoom,
  onRetryConnection,
  onTogglePartyMode,
  onGovernanceChange,
  onSwitchToHost,
  onLeaveRoom,
  onOpenScanner,
  onOpenOnboarding,
  onOpenSupport,
  onThemeChange,
  onAmoledChange,
  onNotify,
}: RoomHostPanelProps) {
  const [copied, setCopied] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [lastRoom, setLastRoom] = useState('');
  useEffect(() => {
    if (role !== 'none') return;
    let live = true;
    try {
      const code = localStorage.getItem('himig_last_room_v1')?.toUpperCase() ?? '';
      if (code.length >= 4) void isRoomActive(code).then((active) => { if (live && active) setLastRoom(code); });
    } catch { /* storage unavailable */ }
    return () => { live = false; };
  }, [role]);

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
      <section className="card" aria-label="This Room">
        <div className="admin-row">
          <div>
            <strong>This Room</strong>
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
              {role === 'host' ? `${connectedPeers} guest(s) connected` : peerStatus}
            </div>
          </div>
          <span className="pill-badge ok tabular">{roomCode}</span>
        </div>

        {qrDataUrl && (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <div style={{ background: '#fff', padding: '0.6rem', borderRadius: 12, width: 176, height: 176 }}>
              <img
                src={qrDataUrl}
                alt={`QR code for room ${roomCode}`}
                style={{ width: '100%', height: '100%', display: 'block' }}
              />
            </div>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
          <button type="button" onClick={() => void handleCopyCode()}>
            {copied ? <IconCheck size={15} /> : null}
            {copied ? 'Copied' : 'Copy Code'}
          </button>
          <button type="button" className="tonal" onClick={() => void handleShareInvite()}>
            <IconExternal size={15} /> Share Invite
          </button>
        </div>

        {role === 'host' && (
          <>
          <div className="admin-row">
            <div>
              <strong>Party Mode</strong>
              <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
                {partyMode ? 'All guests can edit & skip' : 'Guests manage only their own songs'}
              </div>
            </div>
            <button
              type="button"
              className={partyMode ? 'tonal' : ''}
              aria-pressed={partyMode}
              onClick={() => onTogglePartyMode(!partyMode)}
            >
              {partyMode ? 'On' : 'Off'}
            </button>
          </div>
          <label className="admin-row">Reserve limit per guest
            <input type="number" min="1" max="20" value={maxSongsPerGuest ?? 5} disabled={maxSongsPerGuest === null} onChange={(e) => onGovernanceChange({ maxSongsPerGuest: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })} />
            <button type="button" aria-pressed={maxSongsPerGuest === null} onClick={() => onGovernanceChange({ maxSongsPerGuest: maxSongsPerGuest === null ? 5 : null })}>{maxSongsPerGuest === null ? 'Unlimited' : 'Limited'}</button>
          </label>
          <label className="admin-row">Max guests
            <input type="number" min="1" max="99" value={maxGuests ?? 20} disabled={maxGuests === null} onChange={(e) => onGovernanceChange({ maxGuests: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })} />
            <button type="button" aria-pressed={maxGuests === null} onClick={() => onGovernanceChange({ maxGuests: maxGuests === null ? 20 : null })}>{maxGuests === null ? 'Unlimited' : 'Limited'}</button>
          </label>
          <div className="admin-row"><span>Allow Multiple Reserves (max 2×)</span><button type="button" aria-pressed={allowMultipleReserves} onClick={() => onGovernanceChange({ allowMultipleReserves: !allowMultipleReserves })}>{allowMultipleReserves ? 'On' : 'Off'}</button></div>
          </>
        )}

        {role === 'remote' && onRetryConnection && peerStatus !== 'Connected' && (
          <button type="button" className="tonal" onClick={onRetryConnection}>
            Retry Connection
          </button>
        )}
        {role === 'remote' && (
          <button type="button" onClick={onSwitchToHost}>
            <IconUsers size={15} /> Switch to Host
          </button>
        )}
        {role !== 'none' && (
          <button
            type="button"
            className="danger"
            onClick={() => (needsLeaveConfirm ? setConfirmLeave(true) : onLeaveRoom())}
          >
            Leave Room
          </button>
        )}
      </section>

      <section className="card" aria-label="Join Another Room">
        <strong>Join Another Room</strong>
        {lastRoom && <button type="button" className="primary" onClick={() => onJoinRoom(lastRoom)}>Rejoin Room {lastRoom}</button>}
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
      </section>

      <section className="card" aria-label="Appearance and App">
        <strong>Appearance &amp; App</strong>
        <div className="theme-swatches">
          {MATERIAL_THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`swatch-btn ${theme === t.id ? 'active' : ''}`}
              onClick={() => onThemeChange(t.id)}
            >
              <span className="swatch-dot" style={{ background: t.dot }} />
              {t.label}
            </button>
          ))}
        </div>

        <div className="admin-row">
          <div>
            <strong>Pure AMOLED Black</strong>
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>
              True #000000 background for OLED phones &amp; TVs
            </div>
          </div>
          <button
            type="button"
            className={amoled ? 'tonal' : ''}
            aria-pressed={amoled}
            onClick={() => onAmoledChange(!amoled)}
          >
            {amoled ? 'On' : 'Off'}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
          <button type="button" onClick={onOpenOnboarding}>First-Time Guide</button>
          <button type="button" onClick={onOpenSupport}>About &amp; Support</button>
        </div>

      </section>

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
