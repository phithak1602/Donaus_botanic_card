// One shared tilt source for holographic cards: device orientation when available, else the pointer.
// Writes CSS variables --mx / --my (0–100 %) on the element. Off when the player reduces motion.
import { useEffect, useRef } from 'react';
import { reducedMotion } from '@/app/prefs';

export function useTilt<T extends HTMLElement>(enabled: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled || reducedMotion()) return;
    const set = (x: number, y: number) => {
      el.style.setProperty('--mx', `${Math.max(0, Math.min(100, x)).toFixed(1)}%`);
      el.style.setProperty('--my', `${Math.max(0, Math.min(100, y)).toFixed(1)}%`);
    };
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return;
      set(50 + e.gamma * 1.6, 50 + (e.beta - 45) * 1.4);
    };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      set(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
    };
    window.addEventListener('deviceorientation', onOrient);
    el.addEventListener('pointermove', onMove);
    return () => {
      window.removeEventListener('deviceorientation', onOrient);
      el.removeEventListener('pointermove', onMove);
    };
  }, [enabled]);
  return ref;
}
