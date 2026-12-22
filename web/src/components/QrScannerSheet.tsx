import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { IconClose } from './Icons';

interface QrScannerSheetProps {
  open: boolean;
  onClose: () => void;
  onScanned: (roomCode: string) => void;
}

export function extractRoomCodeFromQr(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^[A-Za-z0-9]{4,6}$/.test(trimmed)) return trimmed.toUpperCase();
  try {
    const url = new URL(trimmed);
    const code = url.searchParams.get('code');
    if (code && /^[A-Za-z0-9]{4,6}$/.test(code.trim())) return code.trim().toUpperCase();
  } catch {
    // not a URL
  }
  return null;
}

export function QrScannerSheet({ open, onClose, onScanned }: QrScannerSheetProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  const onScannedRef = useRef(onScanned);
  onCloseRef.current = onClose;
  onScannedRef.current = onScanned;
  const [error, setError] = useState<string | null>(null);
  useFocusTrap(open, sheetRef, onClose);

  useEffect(() => {
    if (!open) return;
    setError(null);
    let active = true;
    let stream: MediaStream | null = null;
    let rafId = 0;

    const finish = (code: string) => {
      active = false;
      onScannedRef.current(code);
      onCloseRef.current();
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera unavailable in this browser. Enter the room code manually.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const detectorCtor = (window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => {
            detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
          };
        }).BarcodeDetector;
        const detector = detectorCtor ? new detectorCtor({ formats: ['qr_code'] }) : null;

        const scanFrame = async () => {
          if (!active) return;
          if (video.readyState >= 2) {
            if (detector) {
              try {
                const hits = await detector.detect(video);
                for (const hit of hits) {
                  const code = hit.rawValue ? extractRoomCodeFromQr(hit.rawValue) : null;
                  if (code) {
                    finish(code);
                    return;
                  }
                }
              } catch {
                // fall back to jsqr
              }
            }
            const canvas = canvasRef.current;
            if (canvas && video.videoWidth > 0 && video.videoHeight > 0) {
              const scale = Math.min(1, 640 / video.videoWidth);
              canvas.width = Math.round(video.videoWidth * scale);
              canvas.height = Math.round(video.videoHeight * scale);
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const decoded = jsQR(img.data, img.width, img.height);
                if (decoded?.data) {
                  const code = extractRoomCodeFromQr(decoded.data);
                  if (code) {
                    finish(code);
                    return;
                  }
                }
              }
            }
          }
          rafId = window.requestAnimationFrame(() => void scanFrame());
        };
        rafId = window.requestAnimationFrame(() => void scanFrame());
      } catch {
        setError('Camera permission denied. Allow camera access or enter the room code manually.');
      }
    };

    void start();

    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="preview-backdrop" style={{ alignItems: 'center', zIndex: 110 }} onClick={onClose} role="dialog" aria-modal="true" aria-label="Scan Room QR Code">
      <div ref={sheetRef} className="preview-sheet" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
        <div className="preview-head">
          <div className="preview-head-meta">
            <div className="preview-title">Scan Room QR Code</div>
            <div className="preview-sub">Point camera at the host screen&apos;s QR code</div>
          </div>
          <button type="button" className="icon-btn" aria-label="Close scanner" onClick={onClose}>
            <IconClose size={18} />
          </button>
        </div>

        <div className="preview-frame-wrap" style={{ aspectRatio: '1 / 1' }}>
          <video ref={videoRef} playsInline muted className="qr-video" />
          <canvas ref={canvasRef} style={{ display: 'none' }} />
        </div>

        {error && <div className="hint-box" style={{ color: 'var(--warn)' }}>{error}</div>}
      </div>
    </div>
  );
}
