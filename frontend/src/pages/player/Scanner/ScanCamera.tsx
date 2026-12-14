// The Scanner's camera: the app's shared rear camera (games/_shared/cameraHold.ts: owner, 2026-12-08, "every scan asks
// for the camera again": it stays open 3 min after leaving, so the next scan and the AR games do not ask again)
// played in a <video> that fills its parent, and a QR reader on its frames: BarcodeDetector where the browser reads
// QR codes natively (Chrome Android, Samsung Internet…), else ZXing from the html5-qrcode package (iPhone Safari…).
// The running track is handed up for the torch.
import { useEffect, useRef, type RefObject } from 'react';
import type { QrScanError } from '@/components/QrScanner';
import { mapCameraError, startCamera, type CameraHandle } from '@/games/_shared/camera';
import { frameCrop, nearestToCentre } from './scanRegion';

interface DetectedBarcode {
  rawValue: string;
  boundingBox?: { x: number; y: number; width: number; height: number };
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

type Read = (image: HTMLCanvasElement) => Promise<string | null>;

/** BarcodeDetector on the part of the frame inside the scan square. */
function nativeReader(): Read {
  const detector = new (ctor() as BarcodeDetectorCtor)({ formats: ['qr_code'] });
  return async (img) => nearestToCentre((await detector.detect(img)).filter((c) => c.rawValue), img.width, img.height)?.rawValue ?? null;
}

function frameGrabber(frame: RefObject<HTMLElement | null>) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  return (v: HTMLVideoElement): HTMLCanvasElement | null => {
    if (!ctx || !v.videoWidth || !v.videoHeight) return null;
    const square = frame.current?.getBoundingClientRect();
    const crop = (square && frameCrop(v.videoWidth, v.videoHeight, v.getBoundingClientRect(), square)) || { x: 0, y: 0, w: v.videoWidth, h: v.videoHeight };
    const k = Math.min(1, 800 / Math.max(crop.w, crop.h));
    canvas.width = Math.round(crop.w * k);
    canvas.height = Math.round(crop.h * k);
    ctx.drawImage(v, crop.x, crop.y, crop.w, crop.h, 0, 0, canvas.width, canvas.height);
    return canvas;
  };
}

/** ZXing (html5-qrcode's decoder, loaded on first use). */
async function zxingReader(): Promise<Read> {
  const [{ Html5QrcodeShim }, { BaseLoggger, Html5QrcodeSupportedFormats }] = await Promise.all([import('html5-qrcode/esm/code-decoder'), import('html5-qrcode/esm/core')]);
  const decoder = new Html5QrcodeShim([Html5QrcodeSupportedFormats.QR_CODE], false, false, new BaseLoggger(false));
  return async (img) => {
    try {
      return (await decoder.decodeAsync(img)).text || null;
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
  frame,
}: {
  /** BarcodeDetector reads QR codes here (nativeQrSupported) */
  native: boolean;
  onResult: (text: string) => void;
  onError: (code: QrScanError) => void;
  onTrack: (track: MediaStreamTrack | null) => void;
  paused: boolean;
  frame: RefObject<HTMLElement | null>;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const cb = useRef({ onResult, onError, onTrack, paused });
  cb.current = { onResult, onError, onTrack, paused };

  useEffect(() => {
    let stopped = false;
    let cam: CameraHandle | null = null;
    let timer = 0;
    let last = { text: '', at: 0 };

    const grab = frameGrabber(frame);
    const loop = (read: Read) => {
      const tick = async () => {
        const v = video.current;
        if (stopped || !v) return;
        if (!cb.current.paused && v.readyState >= 2) {
          try {
            const image = grab(v);
            const text = image ? await read(image) : null;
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
  }, [native, frame]);

  return <video ref={video} muted playsInline autoPlay aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />;
}
