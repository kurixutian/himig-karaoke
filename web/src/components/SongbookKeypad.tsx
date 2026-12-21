import { useState } from 'react';
import type { LocalTrack } from '@himig-karaoke/shared';
import { api } from '../lib/api';

interface SongbookKeypadProps {
  token: string;
  onQueueLocal: (track: LocalTrack, playNext: boolean) => Promise<void>;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', 'CLR'];

export function SongbookKeypad({ token, onQueueLocal }: SongbookKeypadProps) {
  const [digits, setDigits] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleKey = (key: string) => {
    setStatus(null);
    if (key === 'CLR') {
      setDigits('');
      return;
    }
    if (key === '⌫') {
      setDigits((prev) => prev.slice(0, -1));
      return;
    }
    if (digits.length < 5) {
      setDigits((prev) => prev + key);
    }
  };

  const handleDial = async () => {
    if (digits.length === 0) return;
    setBusy(true);
    setStatus(null);
    try {
      const code = digits.padStart(5, '0');
      const res = await api.library(token, code);
      const exact = res.tracks.find((t) => t.songbookNumber === code);
      if (!exact) {
        setStatus(`No song found for #${code}`);
        return;
      }
      await onQueueLocal(exact, false);
      setStatus(`Queued #${code}: ${exact.title}`);
      setDigits('');
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Lookup failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="keypad-box">
      <div className="keypad-display" aria-live="polite">
        {digits ? `#${digits.padEnd(5, '_')}` : '#_ _ _ _ _'}
      </div>
      <div className="keypad-grid">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            className="keypad-btn"
            onClick={() => handleKey(k)}
          >
            {k}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="primary"
        disabled={busy || digits.length === 0}
        onClick={() => void handleDial()}
      >
        {busy ? 'Looking up...' : 'Queue Songbook #'}
      </button>
      {status && <div className="hint-box">{status}</div>}
    </div>
  );
}
