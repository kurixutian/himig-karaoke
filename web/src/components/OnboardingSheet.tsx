import { useRef, useState } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { MATERIAL_THEMES, type MaterialTheme } from '../hooks/useTheme';
import { IconMonitor, IconQr, IconUsers } from './Icons';
import { ANIMAL_AVATARS, loadUserIdentity, saveUserIdentity } from '../lib/userIdentity';

export { MATERIAL_THEMES, applyTheme, loadTheme, type MaterialTheme } from '../hooks/useTheme';
export type RoomChoice = 'host' | 'join' | 'scan';

const ONBOARD_KEY = 'himig_ktv_onboarded_v2';

export function hasCompletedOnboarding(): boolean {
  try {
    return localStorage.getItem(ONBOARD_KEY) === '1';
  } catch {
    return false;
  }
}

export function markOnboardingComplete(): void {
  try {
    localStorage.setItem(ONBOARD_KEY, '1');
  } catch {
    // ignore
  }
}

interface OnboardingSheetProps {
  initialName: string;
  initialStep?: 0 | 1 | 2;
  requireChoice?: boolean;
  rejoinRoomCode?: string;
  theme: MaterialTheme;
  onThemeChange: (t: MaterialTheme) => void;
  onFinish: (singerName: string, choice: RoomChoice, roomCode?: string) => void;
}

export function OnboardingSheet({
  initialName,
  initialStep = 0,
  requireChoice = false,
  rejoinRoomCode = '',
  theme,
  onThemeChange,
  onFinish,
}: OnboardingSheetProps) {
  const [step, setStep] = useState(initialStep);
  const [joining, setJoining] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState(initialName === 'Guest' ? '' : initialName);
  const [avatarId, setAvatarId] = useState(() => loadUserIdentity().avatarId);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(true, sheetRef);

  const finish = (choice: RoomChoice, roomCode?: string) => {
    markOnboardingComplete();
    saveUserIdentity({ displayName: name.trim() || 'Guest', avatarId });
    onFinish(name.trim() || 'Guest', choice, roomCode);
  };

  return (
    <div className="preview-backdrop" style={{ alignItems: 'center', zIndex: 100 }} role="dialog" aria-modal="true" aria-label="Welcome to Himig Karaoke">
      <div ref={sheetRef} className="preview-sheet onboard-sheet" tabIndex={-1}>
        {step === 0 && (
          <>
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <span className="brand-mark" style={{ width: 52, height: 52, borderRadius: 16 }}>
                <img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="Himig Karaoke" />
              </span>
            </div>
            <div>
              <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.45rem', letterSpacing: '-0.02em' }}>Welcome to Himig Karaoke</h2>
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.9rem', lineHeight: 1.45 }}>
                Pick a Material You palette for your session.
              </p>
            </div>
            <div className="theme-swatches" style={{ justifyContent: 'center' }}>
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
          </>
        )}

        {step === 1 && (
          <>
            <div>
              <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.35rem', letterSpacing: '-0.02em' }}>What should we call you?</h2>
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.88rem' }}>
                Shown beside the songs you reserve and reactions you send.
              </p>
            </div>
            <input
              type="text"
              placeholder="Enter singer name"
              maxLength={32}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="micro-label" style={{ textAlign: 'left', marginBottom: '-0.4rem' }}>Choose your singer avatar</div>
            <div aria-label="Choose an animal avatar" className="avatar-choice-grid">
              {ANIMAL_AVATARS.map((avatar) => (
                <button
                  key={avatar.id}
                  type="button"
                  className={`avatar-choice-btn${avatarId === avatar.id ? ' active' : ''}`}
                  aria-label={avatar.label}
                  aria-pressed={avatarId === avatar.id}
                  onClick={() => setAvatarId(avatar.id)}
                >
                  {avatar.emoji}
                </button>
              ))}
            </div>
          </>
        )}

        {step === 2 && !joining && (
          <>
            <div>
              <h2 style={{ margin: '0 0 0.35rem', fontSize: '1.35rem', letterSpacing: '-0.02em' }}>Host or Join a room</h2>
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.86rem', lineHeight: 1.45 }}>
                Host shows the QR code and room code immediately. Join opens the code box and QR scanner.
              </p>
            </div>
            {rejoinRoomCode && (
              <button
                type="button"
                className="primary"
                style={{ width: '100%' }}
                onClick={() => finish('join', rejoinRoomCode)}
              >
                Rejoin Room {rejoinRoomCode}
              </button>
            )}
            <div className="onboard-choice-grid">
              <button type="button" className="onboard-choice-card featured" onClick={() => finish('host')}>
                <IconMonitor size={20} />
                <span className="onboard-choice-title">Host a room</span>
                <span className="onboard-choice-sub">Show QR code &amp; play stage</span>
              </button>
              <button type="button" className="onboard-choice-card" onClick={() => setJoining(true)}>
                <IconUsers size={20} />
                <span className="onboard-choice-title">Join a room</span>
                <span className="onboard-choice-sub">Enter code to reserve songs</span>
              </button>
            </div>
            <button type="button" className="btn-secondary" style={{ width: '100%' }} onClick={() => finish('scan')}>
              <IconQr size={16} /> Scan QR code to join
            </button>
          </>
        )}

        {step === 2 && joining && (
          <form
            style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (code.trim().length >= 4) finish('join', code.trim().toUpperCase());
            }}
          >
            <div>
              <h2 style={{ margin: '0 0 0.3rem', fontSize: '1.35rem', letterSpacing: '-0.02em' }}>Join a room</h2>
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.86rem' }}>
                Enter the 5-character code from the host screen or scan its QR code.
              </p>
            </div>
            <input
              type="text"
              className="pair-code-input"
              placeholder="K7M2P"
              maxLength={6}
              autoCapitalize="characters"
              autoComplete="off"
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <button type="submit" className="primary" style={{ width: '100%' }} disabled={code.trim().length < 4}>
              Join Room
            </button>
            <button type="button" className="tonal" style={{ width: '100%' }} onClick={() => finish('scan')}>
              <IconQr size={16} /> Scan QR Code
            </button>
          </form>
        )}

        <div className="onboard-footer">
          <div className="onboard-footer-left">
            {joining ? (
              <button type="button" className="ghost" onClick={() => setJoining(false)}>
                Back
              </button>
            ) : !requireChoice ? (
              <button type="button" className="ghost" onClick={() => finish('host')}>
                Skip
              </button>
            ) : null}
          </div>
          <div className="onboard-dots">
            {[0, 1, 2].map((i) => (
              <span key={i} className={`onboard-dot ${step === i ? 'active' : ''}`} />
            ))}
          </div>
          <div className="onboard-footer-right">
            {step < 2 ? (
              <button type="button" className="primary" onClick={() => setStep(step === 0 ? 1 : 2)}>
                Next
              </button>
            ) : !joining ? (
              <button type="button" className="ghost" style={{ fontSize: '0.8rem', padding: '0.45rem 0.65rem' }} onClick={() => setStep(1)}>
                Name &amp; Theme
              </button>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
