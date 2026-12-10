// Camera QR scanner (html5-qrcode, loaded only when a scanner mounts). Used by JoinGroup and the Scanner page.
//
//   <QrScanner onResult={(text) => …} onError={(code) => …} paused={busy}>
//     {overlay: frame, hint…}            ← drawn above the video
//   </QrScanner>
//
// The box fills its parent (position: absolute; inset: 0), so the caller decides size and shape.
// No camera / permission denied / not HTTPS → onError(code) once and `fallback` is shown instead of the video
// (default: a small "type the code" form that calls onResult with the typed text). Pass fallback={null}
// when the page has its own manual entry. `enabled={false}` never touches the camera (visual tests, a code
// already known from the URL).
import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export type QrScanError = 'NO_CAMERA' | 'PERMISSION_DENIED' | 'INSECURE' | 'START_FAILED';

export interface QrScannerProps {
  /** decoded text; the same text is not reported again within 2 s */
  onResult: (text: string) => void;
  /** the camera could not start; `fallback` is shown from now on */
  onError?: (code: QrScanError) => void;
  /** keep the video running but ignore results (e.g. while a scanned code is being checked) */
  paused?: boolean;
  /** false = do not start the camera */
  enabled?: boolean;
  /** shown instead of the video when the camera is unavailable; undefined = built-in manual form */
  fallback?: ReactNode | ((code: QrScanError) => ReactNode);
  /** overlay above the video (frame, hint) */
  children?: ReactNode;
  style?: CSSProperties;
  /** frames decoded per second */
  fps?: number;
}

type Phase = 'idle' | 'starting' | 'live' | QrScanError;

function errorCode(e: unknown): QrScanError {
  const s = String((e as any)?.name ?? '') + ' ' + String((e as any)?.message ?? e ?? '');
  if (/NotAllowed|Permission|denied/i.test(s)) return 'PERMISSION_DENIED';
  if (/NotFound|not found|Overconstrained|DevicesNotFound|no camera/i.test(s)) return 'NO_CAMERA';
  if (/secure|https/i.test(s)) return 'INSECURE';
  return 'START_FAILED';
}

export function QrScanner({ onResult, onError, paused = false, enabled = true, fallback, children, style, fps = 10 }: QrScannerProps) {
  const id = 'qr-' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [phase, setPhase] = useState<Phase>('idle');
  const cb = useRef({ onResult, onError, paused });
  cb.current = { onResult, onError, paused };
  const last = useRef<{ text: string; at: number }>({ text: '', at: 0 });

  useEffect(() => {
    if (!enabled) {
      setPhase('idle');
      return;
    }
    const fail = (code: QrScanError) => {
      setPhase(code);
      cb.current.onError?.(code);
    };
    if (typeof window !== 'undefined' && !window.isSecureContext) return fail('INSECURE');
    if (!navigator.mediaDevices?.getUserMedia) return fail('NO_CAMERA');

    let cancelled = false;
    let scanner: import('html5-qrcode').Html5Qrcode | null = null;
    setPhase('starting');
    // start() is async: keep its promise so cleanup (StrictMode runs it right away) stops after it settles
    const started = import('html5-qrcode')
      .then(({ Html5Qrcode, Html5QrcodeSupportedFormats }) => {
        if (cancelled) return;
        scanner = new Html5Qrcode(id, { verbose: false, formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE], useBarCodeDetectorIfSupported: true });
        return scanner.start(
          { facingMode: 'environment' },
          { fps, disableFlip: false },
          (text) => {
            if (cb.current.paused) return;
            const now = Date.now();
            if (text === last.current.text && now - last.current.at < 2000) return;
            last.current = { text, at: now };
            cb.current.onResult(text);
          },
          () => {
            /* no QR in this frame */
          },
        );
      })
      .then(() => {
        if (!cancelled && scanner) setPhase('live');
      })
      .catch((e) => {
        if (!cancelled) fail(errorCode(e));
      });

    return () => {
      cancelled = true;
      started.finally(() => {
        const s = scanner;
        if (!s) return;
        try {
          if (s.isScanning) s.stop().then(() => s.clear()).catch(() => undefined);
          else s.clear();
        } catch {
          /* already stopped */
        }
      });
    };
  }, [enabled, id, fps]);

  const failed = phase !== 'idle' && phase !== 'starting' && phase !== 'live';
  let fb: ReactNode = null;
  if (failed) fb = typeof fallback === 'function' ? fallback(phase) : fallback === undefined ? <ManualEntry onSubmit={onResult} /> : fallback;

  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', ...style }} data-scanner={phase}>
      {/* html5-qrcode sets position: relative on its box when it starts (and a pixel width on the video), so the box
          lost its height and the picture covered only the top of the page, out of line with the Scanner frame
          (owner, 2026-12-08): keep the box and the video on the whole area */}
      <style>{`#${id}{position:absolute!important;inset:0!important;width:auto!important;height:auto!important;padding:0!important;border:0!important;overflow:hidden}#${id} video{position:absolute;inset:0;width:100%!important;height:100%!important;object-fit:cover;display:block}#${id} canvas{display:none}`}</style>
      <div id={id} aria-hidden="true" style={{ position: 'absolute', inset: 0, display: failed || !enabled ? 'none' : 'block' }} />
      {failed ? fb : null}
      {children}
    </div>
  );
}

/** Built-in fallback: type the code printed under the QR. */
function ManualEntry({ onSubmit }: { onSubmit: (text: string) => void }) {
  const { t } = useTranslation();
  const [v, setV] = useState('');
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (v.trim()) onSubmit(v.trim());
      }}
      style={{ position: 'absolute', left: 16, right: 16, top: '50%', transform: 'translateY(-50%)', display: 'flex', gap: 8, zIndex: 1 }}
    >
      <label style={{ flex: 1, minWidth: 0 }}>
        <span className="sr-only">{t('scanner_manual')}</span>
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder={t('scanner_manual')}
          autoComplete="off"
          autoCapitalize="characters"
          style={{ width: '100%', height: 52, boxSizing: 'border-box', borderRadius: 16, border: '3px solid #0E2419', background: '#FFFDF8', padding: '0 12px', fontWeight: 800, fontSize: 18, color: '#1B3B2B' }}
        />
      </label>
      <button type="submit" style={{ height: 52, padding: '0 18px', borderRadius: 16, border: '3px solid #0E2419', background: '#E8C95A', fontWeight: 900, fontSize: 18, color: '#1B3B2B', boxSizing: 'border-box' }}>
        {t('scanner_go')}
      </button>
    </form>
  );
}
