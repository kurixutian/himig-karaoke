import { useState, type FormEvent } from 'react';

interface PairGateProps {
  title?: string;
  subtitle?: string;
  onSubmit: (code: string, singerName: string) => Promise<void>;
  error: string | null;
  initialSinger?: string;
}

export function PairGate({
  title = 'Himig Karaoke',
  subtitle = 'Enter the 5-character room code shown on the TV screen.',
  onSubmit,
  error,
  initialSinger = '',
}: PairGateProps) {
  const [code, setCode] = useState('');
  const [singerName, setSingerName] = useState(initialSinger);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    try {
      await onSubmit(code.trim().toUpperCase(), singerName.trim() || 'Guest');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="pair-gate" onSubmit={(e) => void handleSubmit(e)}>
      <h1 style={{ margin: 0, fontSize: '1.6rem' }}>
        {title}
      </h1>
      <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.92rem' }}>{subtitle}</p>
      <input
        type="text"
        className="pair-code-input"
        placeholder="K7M2P"
        maxLength={6}
        autoCapitalize="characters"
        autoComplete="off"
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
      />
      <input
        type="text"
        placeholder="Your singer name (optional)"
        maxLength={32}
        value={singerName}
        onChange={(e) => setSingerName(e.target.value)}
      />
      {error && <div className="error-text">{error}</div>}
      <button type="submit" className="primary" disabled={busy || code.trim().length < 4}>
        {busy ? 'Connecting...' : 'Join Room'}
      </button>
      <div className="hint-box">
        Can&apos;t open? Make sure your phone is on the same Wi-Fi and not using mobile data or a VPN.
      </div>
    </form>
  );
}
