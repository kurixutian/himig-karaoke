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

  const isStaticPagesHost =
    typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io');

  if (isStaticPagesHost) {
    return (
      <div className="pair-gate">
        <h1 style={{ margin: 0, fontSize: '1.6rem' }}>{title}</h1>
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.92rem' }}>
          Himig Karaoke runs <strong>locally on your home Wi-Fi</strong> with zero Docker and no cloud server.
        </p>
        <div className="hint-box" style={{ textAlign: 'left' }}>
          <strong>1. TV98 / Android TV / Phone APK:</strong>
          <br />
          Install the latest sideloaded APK on your TV or phone, tap <strong>Host / TV Display</strong>, then scan the QR code from any phone on the same Wi-Fi.
          <br />
          <br />
          <strong>2. Laptop / PC / Termux (Browser-first):</strong>
          <br />
          <code>git clone https://github.com/kurixutian/himig-karaoke</code>
          <br />
          <code>npm install &amp;&amp; npm run build &amp;&amp; npm start</code>
          <br />
          Then open <code>http://&lt;your-ip&gt;:8555/tv</code>.
        </div>
        <a
          href="https://github.com/kurixutian/himig-karaoke/releases/latest"
          target="_blank"
          rel="noreferrer"
          style={{ textDecoration: 'none' }}
        >
          <button type="button" className="primary" style={{ width: '100%' }}>
            Download Android APK (GitHub Releases)
          </button>
        </a>
        <a
          href="https://github.com/kurixutian/himig-karaoke"
          target="_blank"
          rel="noreferrer"
          style={{ textDecoration: 'none' }}
        >
          <button type="button" style={{ width: '100%' }}>
            View Source &amp; Setup Guide
          </button>
        </a>
      </div>
    );
  }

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
