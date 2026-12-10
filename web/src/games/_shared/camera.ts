// Rear camera for the AR games (docs/05 "เกมที่ใช้กล้อง"): getUserMedia → <video>, stop on unmount. The stream is the
// app's shared one (cameraHold.ts: the Scanner and the games use the same camera, kept open 3 min after the last
// user so the browser does not ask again). Any failure is
// reported as a short code; the game then calls onFallback(cameraFallbackReason(code)) and the host switches to the
// station's fallback game (FallbackNotice). Call startCamera from a tap where possible (iOS permission prompt).

import { acquireCamera, releaseCamera } from './cameraHold';

export type CameraErrorCode =
  /** no getUserMedia (old browser / in-app webview) */
  | 'unsupported'
  /** page not on https (camera needs a secure context) */
  | 'insecure'
  /** the player (or the browser setting) refused */
  | 'denied'
  /** no camera that matches */
  | 'not_found'
  /** the camera is busy (another app) or failed to start */
  | 'in_use'
  | 'unknown';

export class CameraError extends Error {
  constructor(public code: CameraErrorCode) {
    super(`camera:${code}`);
    this.name = 'CameraError';
  }
}

/** getUserMedia DOMException → code (pure, unit tested). */
export function mapCameraError(e: unknown): CameraErrorCode {
  if (e instanceof CameraError) return e.code;
  const name = (e as { name?: string } | null)?.name ?? '';
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return 'not_found';
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'in_use';
    case 'TypeError':
      return 'unsupported';
    default:
      return 'unknown';
  }
}

/** Reason string for MountOptions.onFallback (FallbackNotice reads the "camera" part). */
export const cameraFallbackReason = (code: CameraErrorCode) => `camera:${code}`;

export interface CameraHandle {
  stream: MediaStream;
  video: HTMLVideoElement | null;
  stop(): void;
}

/** Why the camera cannot even be asked for, or null. Does not prompt. */
export function cameraUnavailable(): CameraErrorCode | null {
  if (typeof window === 'undefined') return 'unsupported';
  if (!window.isSecureContext) return 'insecure';
  if (!navigator.mediaDevices?.getUserMedia) return 'unsupported';
  return null;
}

/** Opens the rear camera (any camera if the device has no rear one), 1280 × 720 when it can. Throws CameraError. */
export async function openRearCamera(): Promise<MediaStream> {
  const pre = cameraUnavailable();
  if (pre) throw new CameraError(pre);
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
  } catch (e) {
    const code = mapCameraError(e);
    if (code !== 'not_found') throw new CameraError(code);
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
    } catch (e2) {
      throw new CameraError(mapCameraError(e2));
    }
  }
}

/**
 * The rear camera (the app's shared stream, see cameraHold.ts) played in `video` if given (muted, inline: required by
 * iOS). stop() hands it back (it stays open a while for the next page). Throws CameraError.
 */
export async function startCamera(video?: HTMLVideoElement | null): Promise<CameraHandle> {
  const pre = cameraUnavailable();
  if (pre) throw new CameraError(pre);
  const stream = await acquireCamera(openRearCamera);
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (video && video.srcObject === stream) video.srcObject = null;
    releaseCamera(stream);
  };
  if (video) {
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.srcObject = stream;
    try {
      await video.play();
    } catch {
      /* autoplay refused: the stream is still attached; a later tap can call video.play() */
    }
  }
  return { stream, video: video ?? null, stop };
}

/** Asks once (permission prompt) and hands the camera back (kept a while for the game): "ลองเปิดกล้องอีกครั้ง". */
export async function probeCamera(): Promise<CameraErrorCode | null> {
  try {
    const h = await startCamera(null);
    h.stop();
    return null;
  } catch (e) {
    return mapCameraError(e);
  }
}
