import { useRef, useState } from 'react';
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
  const [guideOpen, setGuideOpen] = useState(false);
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
        <button type="button" onClick={() => setGuideOpen(true)}>Ad-Blocker Guide</button>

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
      {guideOpen && <div className="preview-backdrop support-guide-backdrop" role="dialog" aria-modal="true" aria-label="Ad-Blocker Guide" onClick={() => setGuideOpen(false)}><div className="preview-sheet support-sheet" onClick={(e) => e.stopPropagation()}><div className="preview-head"><strong>Ad-Blocker Guide</strong><button type="button" className="icon-btn" onClick={() => setGuideOpen(false)} aria-label="Close guide"><IconClose size={18} /></button></div><p>Brave: enable Shields for this site. Desktop Edge or Firefox: install uBlock Origin from the browser’s official add-on store and keep its default lists updated. Android TV: choose a browser with built-in blocking where available. YouTube may still show some ads.</p></div></div>}
    </div>
  );
}
