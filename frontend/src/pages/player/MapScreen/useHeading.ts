import { useCallback, useEffect, useRef, useState } from 'react';
import { requestMotionPermission } from '@/games/_shared/capabilities';
import { compassHeading, followAngle } from './heading';

type IosOrientationEvent = DeviceOrientationEvent & { webkitCompassHeading?: number | null };
type PermissionCtor = { requestPermission?: () => Promise<string> };

const STEP_DEG = 2;
const ASK_AFTER_MS = 900;

function needsPermission(): boolean {
  if (typeof window === 'undefined' || typeof window.DeviceOrientationEvent === 'undefined') return false;
  return typeof (window.DeviceOrientationEvent as unknown as PermissionCtor).requestPermission === 'function';
}

function screenAngle(): number {
  if (typeof screen !== 'undefined' && screen.orientation) return screen.orientation.angle;
  return (window as unknown as { orientation?: number }).orientation ?? 0;
}

export function useHeading(enabled: boolean): { heading: number | null; askTap: boolean; enable: () => void } {
  const [heading, setHeading] = useState<number | null>(null);
  const [askTap, setAskTap] = useState(false);
  const [refused, setRefused] = useState(false);
  const smooth = useRef<number | null>(null);
  const shown = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || typeof window.DeviceOrientationEvent === 'undefined') return;
    const onEvt = (e: Event) => {
      const o = e as IosOrientationEvent;
      const h = compassHeading(
        { alpha: o.alpha, absolute: o.absolute, webkitCompassHeading: o.webkitCompassHeading },
        screenAngle(),
      );
      if (h == null) return;
      smooth.current = followAngle(smooth.current, h);
      if (shown.current == null || Math.abs(smooth.current - shown.current) >= STEP_DEG) {
        shown.current = smooth.current;
        setHeading(smooth.current);
        setAskTap(false);
      }
    };
    window.addEventListener('deviceorientationabsolute', onEvt);
    window.addEventListener('deviceorientation', onEvt);
    const timer =
      needsPermission() && !refused ? setTimeout(() => setAskTap(shown.current == null), ASK_AFTER_MS) : null;
    return () => {
      window.removeEventListener('deviceorientationabsolute', onEvt);
      window.removeEventListener('deviceorientation', onEvt);
      if (timer) clearTimeout(timer);
    };
  }, [enabled, refused]);

  const enable = useCallback(() => {
    setAskTap(false);
    void requestMotionPermission().then((ok) => {
      if (!ok) setRefused(true);
    });
  }, []);

  return { heading, askTap: enabled && askTap && !refused, enable };
}
