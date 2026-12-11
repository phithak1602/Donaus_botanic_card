import { angleDiff, wrap360 } from '@/games/_shared/gyro';

export interface OrientationReading {
  alpha: number | null;
  absolute: boolean;
  webkitCompassHeading?: number | null;
}

export function compassHeading(e: OrientationReading, screenAngle: number): number | null {
  const ios = e.webkitCompassHeading;
  if (typeof ios === 'number' && Number.isFinite(ios)) return ios < 0 ? null : wrap360(ios + screenAngle);
  if (!e.absolute || e.alpha == null || !Number.isFinite(e.alpha)) return null;
  return wrap360(360 - e.alpha + screenAngle);
}

export function followAngle(prev: number | null, target: number, k = 0.3): number {
  if (prev == null) return target;
  return prev + angleDiff(target, wrap360(prev)) * k;
}
