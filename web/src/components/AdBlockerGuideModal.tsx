import { useRef } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { IconClose } from './Icons';

interface AdBlockerGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function AdBlockerGuideModal({ open, onClose }: AdBlockerGuideModalProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, sheetRef, onClose);

  if (!open) return null;

  return (
    <div
      className="preview-backdrop"
      style={{ zIndex: 130 }}
      role="dialog"
      aria-modal="true"
      aria-label="Ad-Blocker Guide"
      onClick={onClose}
    >
      <div
        ref={sheetRef}
        className="preview-sheet support-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="preview-head">
          <div className="preview-head-meta">
            <div className="preview-title">Ad-Blocker Guide</div>
            <div className="preview-sub">Keep karaoke sessions uninterrupted</div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close ad-blocker guide">
            <IconClose size={18} />
          </button>
        </div>
        <p className="support-about-copy">
          <strong>Brave Browser:</strong> Enable Brave Shields for this site (works on mobile &amp; desktop).
        </p>
        <p className="support-about-copy">
          <strong>Desktop (Edge / Firefox / Chrome):</strong> Install uBlock Origin (or uBlock Origin Lite) from your browser&apos;s official extension store with default filter lists enabled.
        </p>
        <p className="support-about-copy">
          <strong>Android TV:</strong> Use a TV browser with built-in ad blocking where available. YouTube may still occasionally serve ads depending on platform changes.
        </p>
        <div className="support-dismiss-row">
          <button type="button" className="primary" onClick={onClose}>Got it</button>
        </div>
      </div>
    </div>
  );
}
