import { useCallback, useEffect, useState, type RefObject } from 'react';
import GuideTour, { markTourSeen, tourSeen, tourTarget, type TourStep, type TourTheme } from '@/components/GuideTour';
import { FIXTURE_MODE, VISUAL_MODE } from '@/app/env';
import { C, RADIUS, SANS, T, W } from './ui';

export const adminTourKey = (staffId: number) => `bcq.tour.admin.v2:${staffId}`;

const THEME: TourTheme = {
  font: SANS,
  ink: C.ink,
  muted: C.muted,
  surface: C.card,
  accent: C.green,
  accentText: C.white,
  line: C.field,
  scrim: 'rgba(15, 23, 42, 0.6)',
  ring: '#34D399',
  radius: 16,
  border: 'none',
  shadow: '0 16px 48px rgba(15, 23, 42, 0.3)',
  buttonRadius: RADIUS.pill,
  buttonHeight: 44,
  titleSize: T.num,
  bodySize: T.md,
  weight: W.regular,
  titleWeight: W.black,
  prefer: ['below', 'above', 'right', 'left'],
  className: 'admin-tour-root',
  corner: true,
};

const LABELS = {
  next: 'ถัดไป',
  back: 'ย้อนกลับ',
  skip: 'ปิดทัวร์',
  done: 'เข้าใจแล้ว',
  stepOf: (n: number, total: number) => `${n} จาก ${total}`,
};

const NO_STEPS: TourStep[] = [];

export function useTourReady(
  main: RefObject<HTMLElement | null>,
  steps: TourStep[] = NO_STEPS,
): { any: boolean; loaded: boolean } {
  const [state, setState] = useState({ any: false, loaded: false });
  useEffect(() => {
    const el = main.current;
    if (!el) return;
    let frame = 0;
    const read = () => {
      const any = steps.some((s) => s.target !== 'help' && tourTarget(s) !== null);
      const loaded = !el.querySelector('.bcq-skeleton');
      setState((was) => (was.any === any && was.loaded === loaded ? was : { any, loaded }));
    };
    read();
    if (!steps.length) return;
    const watch = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(read);
    });
    watch.observe(el, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
    };
  }, [main, steps]);
  return state;
}

export interface AdminTourProps {
  staffId: number;
  steps?: TourStep[];
  auto: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function AdminTour({ staffId, steps = NO_STEPS, auto, open, onOpenChange }: AdminTourProps) {
  useEffect(() => {
    if (!auto || FIXTURE_MODE || VISUAL_MODE || tourSeen(adminTourKey(staffId))) return;
    markTourSeen(adminTourKey(staffId));
    onOpenChange(true);
  }, [auto, staffId, onOpenChange]);

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  return <GuideTour steps={steps} open={open} onClose={close} theme={THEME} labels={LABELS} />;
}
