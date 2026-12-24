import { useRef } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { IconClose, IconCoffee, IconExternal, IconHeart, IconStar } from './Icons';
import { APP_VERSION, FACEBOOK_PROFILE_URL } from '../lib/appLinks';

export const SUPPORT_MUTED_KEY = 'himig_karaoke_support_muted';
export const SUPPORT_SONG_COUNT_KEY = 'himig_karaoke_songs_since_support';
const BUY_ME_A_COFFEE_URL = 'https://buymeacoffee.com/kurixutian';
const GITHUB_REPO_URL = 'https://github.com/kurixutian/himig-karaoke';

interface SupportAboutSheetProps {
  open: boolean;
  isAutoPrompt?: boolean;
  onClose: () => void;
  onMuteAutoPrompt: () => void;
}

export function SupportAboutSheet({
  open,
  isAutoPrompt = false,
  onClose,
  onMuteAutoPrompt,
}: SupportAboutSheetProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, sheetRef, onClose);

  if (!open) return null;

  return (
    <div
      className="preview-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="About and Support Himig Karaoke"
    >
      <div ref={sheetRef} className="preview-sheet support-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="preview-head">
          <div className="preview-head-meta">
            <div className="preview-title">
              {isAutoPrompt ? 'Enjoying the sing-along?' : 'About & Support'}
            </div>
            <div className="preview-sub">Himig Karaoke · Made by kurixutian</div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
            <IconClose size={18} />
          </button>
        </div>

        <p className="support-about-copy">
          Hi, I&apos;m Christian Lawrence Lim (kurixutian), an indie developer from Quezon City building
          Himig &amp; Himig Karaoke so friends can sing together anywhere — free, local-first, and ad-free.
        </p>
        <div className="support-actions">
          <a className="support-btn" href="https://github.com/kurixutian/himig-karaoke" target="_blank" rel="noreferrer">GitHub Repository <IconExternal size={14} /></a>
          <a className="support-btn" href="https://github.com/kurixutian" target="_blank" rel="noreferrer">GitHub Profile <IconExternal size={14} /></a>
          <a className="support-btn" href={FACEBOOK_PROFILE_URL} target="_blank" rel="noreferrer">Facebook Profile <IconExternal size={14} /></a>
        </div>
        <p className="support-note">Version {APP_VERSION} · Built with the Himig Karaoke community.</p>
        <details className="support-note">
          <summary>Ad blocker guide</summary>
          <p>Brave: open Shields for this site and leave ads and trackers blocked. Desktop Edge/Firefox: install uBlock Origin from the browser’s official add-on store, then keep its default filter lists updated. Android TV: use a browser with built-in ad blocking (such as Brave where supported) and enable its Shields for this site. YouTube changes its ad delivery; blockers may not remove every ad.</p>
        </details>

        <div className="support-actions">
          <a
            href={BUY_ME_A_COFFEE_URL}
            target="_blank"
            rel="noreferrer"
            className="support-btn support-btn-primary"
            onClick={onClose}
          >
            <IconCoffee size={17} />
            <span>Buy Me a Coffee</span>
            <IconExternal size={14} />
          </a>
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="support-btn"
            onClick={onClose}
          >
            <IconStar size={17} />
            <span>Star on GitHub</span>
            <IconExternal size={14} />
          </a>
        </div>

        <div className="support-note">
          <IconHeart size={13} />
          <span>Optional voluntary support — everything stays 100% free.</span>
        </div>

        <div className="support-dismiss-row">
          {isAutoPrompt && (
            <button type="button" className="support-text-btn" onClick={onMuteAutoPrompt}>
              Don&apos;t show again
            </button>
          )}
          <button type="button" onClick={onClose}>
            {isAutoPrompt ? 'Maybe later' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
