// Device orientation for the AR games (objects placed around the player, no WebXR — docs/05). iOS 13+ needs
// DeviceOrientationEvent.requestPermission() from a tap: requestGyro() reuses capabilities.requestMotionPermission.
import { requestMotionPermission } from './capabilities';

export { requestMotionPermission as requestGyro };

/** Where the phone's back camera points: yaw 0–360 (compass-like, clockwise), pitch −90 (floor) … 0 (horizon) … 90 (sky). */
export interface View {
  yaw: number;
  pitch: number;
}

/** Signed shortest difference a − b in degrees, −180 … 180 (pure). */
export function angleDiff(a: number, b: number): number {
  const d = (((a - b) % 360) + 540) % 360 - 180;
  return d === -180 ? 180 : d;
}

export const wrap360 = (a: number) => ((a % 360) + 360) % 360;

/**
 * DeviceOrientation (alpha, beta, gamma, portrait) → camera view. alpha grows counter-clockwise, so yaw = 360 − alpha;
 * beta 90 = phone upright looking at the horizon. (pure)
 */
export function orientationToView(alpha: number | null, beta: number | null, gamma: number | null, screenAngle = 0): View {
  const a = alpha ?? 0;
  let b = beta ?? 90;
  const g = gamma ?? 0;
  // landscape: the roles of beta and gamma swap
  if (screenAngle === 90) b = -g;
  else if (screenAngle === 270 || screenAngle === -90) b = g;
  const pitch = Math.max(-90, Math.min(90, b - 90));
  return { yaw: wrap360(360 - a - screenAngle), pitch };
}

/** Low-pass filter for a View that handles the 359° → 0° jump (pure). k = 0 … 1 (1 = no smoothing). */
export function smoothView(prev: View | null, next: View, k = 0.25): View {
  if (!prev) return next;
  return { yaw: wrap360(prev.yaw + angleDiff(next.yaw, prev.yaw) * k), pitch: prev.pitch + (next.pitch - prev.pitch) * k };
}

export interface GyroHandle {
  stop(): void;
  /** last smoothed view (null until the first event) */
  view(): View | null;
}

/**
 * Starts listening. onView gets smoothed views; onUnavailable fires once if no usable event arrives within
 * `timeoutMs` (desktop browsers expose the event but never fire it) → the game calls onFallback('missing:gyro').
 */
export function startGyro(onView: (v: View) => void, opts: { smoothing?: number; timeoutMs?: number; onUnavailable?: () => void } = {}): GyroHandle {
  let last: View | null = null;
  let got = false;
  const screenAngle = () => (typeof screen !== 'undefined' && screen.orientation ? screen.orientation.angle : ((window as unknown as { orientation?: number }).orientation ?? 0));
  const onEvt = (e: DeviceOrientationEvent) => {
    if (e.alpha == null && e.beta == null) return;
    got = true;
    // iOS gives a true compass heading in webkitCompassHeading
    const heading = (e as DeviceOrientationEvent & { webkitCompassHeading?: number }).webkitCompassHeading;
    const v = orientationToView(heading != null ? 360 - heading : e.alpha, e.beta, e.gamma, screenAngle());
    last = smoothView(last, v, opts.smoothing ?? 0.25);
    onView(last);
  };
  if (typeof window === 'undefined' || typeof window.DeviceOrientationEvent === 'undefined') {
    queueMicrotask(() => opts.onUnavailable?.());
    return { stop: () => undefined, view: () => null };
  }
  window.addEventListener('deviceorientation', onEvt);
  const timer = setTimeout(() => {
    if (!got) opts.onUnavailable?.();
  }, opts.timeoutMs ?? 1500);
  return {
    stop: () => {
      clearTimeout(timer);
      window.removeEventListener('deviceorientation', onEvt);
    },
    view: () => last,
  };
}
