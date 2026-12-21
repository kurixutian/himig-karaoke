import { useRef } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  danger = true,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, sheetRef, onCancel);

  if (!open) return null;

  return (
    <div
      className="preview-backdrop"
      style={{ alignItems: 'center', zIndex: 120 }}
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      onClick={onCancel}
    >
      <div
        ref={sheetRef}
        className="preview-sheet"
        style={{ maxWidth: 380, padding: '1.15rem' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="preview-title" style={{ fontSize: '1.08rem' }}>{title}</div>
        <p style={{ margin: 0, color: 'var(--muted)', fontSize: '0.88rem', lineHeight: 1.45 }}>
          {message}
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
          <button type="button" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? 'danger' : 'primary'}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
