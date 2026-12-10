// The Scanner's camera: the app's shared rear camera (games/_shared/cameraHold.ts: owner, 2026-12-08, "every scan asks
// for the camera again": it stays open 3 min after leaving, so the next scan and the AR games do not ask again)
// played in a <video> that fills its parent, and a QR reader on its frames: BarcodeDetector where the browser reads
// QR codes natively (Chrome Android, Samsung Internet…), else ZXing from the html5-qrcode package (iPhone Safari…).
// The running track is handed up for the torch.
import { useEffect, useRef } from 'react';
import type { QrScanError } from '@/components/QrScanner';
import { mapCameraError, startCamera, type CameraHandle } from '@/games/_shared/camera';

interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}
interface BarcodeDetectorCtor {
  new (opts?: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}
const ctor = (): BarcodeDetectorCtor | null => (typeof window !== 'undefined' && (window as any).BarcodeDetector) || null;

/** true when BarcodeDetector exists and can read QR codes. */
export async function nativeQrSupported(): Promise<boolean> {
  const C = ctor();
  if (!C) return false;
  try {
    const formats = (await C.getSupportedFormats?.()) ?? [];
    return formats.includes('qr_code');
  } catch {
    return false;
  }
}

type Read = (video: HTMLVideoElement) => Promise<string | null>;

/** BarcodeDetector on the video itself. */
function nativeReader(): Read {
  const detector = new (ctor() as BarcodeDetectorCtor)({ formats: ['qr_code'] });
  return async (v) => (await detector.detect(v)).find((c) => c.rawValue)?.rawValue ?? null;
}

/** ZXing (html5-qrcode's decoder, loaded on first use) on a frame drawn into a canvas, at most 800 px wide. */
async function zxingReader(): Promise<Read> {
  const [{ Html5QrcodeShim }, { BaseLoggger, Html5QrcodeSupportedFormats }] = await Promise.all([import('html5-qrcode/esm/code-decoder'), import('html5-qrcode/esm/core')]);
  const decoder = new Html5QrcodeShim([Html5QrcodeSupportedFormats.QR_CODE], false, false, new BaseLoggger(false));
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return async (v) => {
    if (!ctx || !v.videoWidth) return null;
    const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight));
    canvas.width = Math.round(v.videoWidth * k);
    canvas.height = Math.round(v.videoHeight * k);
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    try {
      return (await decoder.decodeAsync(canvas)).text || null;
    } catch {
      return null; // no QR in this frame
    }
  };
}

function scanError(e: unknown): QrScanError {
  const code = mapCameraError(e);
  if (code === 'denied') return 'PERMISSION_DENIED';
  if (code === 'insecure') return 'INSECURE';
  if (code === 'not_found' || code === 'unsupported') return 'NO_CAMERA';
  return 'START_FAILED';
}

export function ScanCamera({
  native,
  onResult,
  onError,
  onTrack,
  paused,
}: {
  /** BarcodeDetector reads QR codes here (nativeQrSupported) */
  native: boolean;
  onResult: (text: string) => void;
  onError: (code: QrScanError) => void;
  onTrack: (track: MediaStreamTrack | null) => void;
  paused: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef({ onResult, onError, onTrack, paused });
  cb.current = { onResult, onError, onTrack, paused };

  useEffect(() => {
    let stopped = false;
    let cam: CameraHandle | null = null;
    let timer = 0;
    let last = { text: '', at: 0 };

    const loop = (read: Read) => {
      const tick = async () => {
        const v = video.current;
        if (stopped || !v) return;
        if (!cb.current.paused && v.readyState >= 2) {
          try {
            const text = await read(v);
            const now = Date.now();
            // the same code is not reported again within 2 s (it is being checked)
            if (text && !stopped && (text !== last.text || now - last.at > 2000)) {
              last = { text, at: now };
              cb.current.onResult(text);
            }
          } catch {
            /* frame not ready */
          }
        }
        if (!stopped) timer = window.setTimeout(tick, native ? 150 : 200);
      };
      tick();
    };

    // a tick later: a mount undone at once (React StrictMode in development) never touches the camera
    const begin = window.setTimeout(async () => {
      try {
        // the reader first: a reader that fails to load leaves no camera open
        const read = native ? nativeReader() : await zxingReader();
        if (stopped) return;
        const handle = await startCamera(video.current);
        if (stopped) return handle.stop();
        cam = handle;
        cb.current.onTrack(handle.stream.getVideoTracks()[0] ?? null);
        loop(read);
      } catch (e) {
        if (!stopped) cb.current.onError(scanError(e));
      }
    }, 0);

    return () => {
      stopped = true;
      clearTimeout(begin);
      clearTimeout(timer);
      cam?.stop();
      cb.current.onTrack(null);
    };
  }, [native]);

  return <video ref={video} muted playsInline autoPlay aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />;
}
