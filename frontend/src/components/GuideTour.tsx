import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { pageScale, screenBox } from '@/app/pageScale';

export interface TourStep {
  target?: string;
  selector?: string;
  title: string;
  body: string;
}

export interface TourTheme {
  font: string;
  ink: string;
  muted: string;
  surface: string;
  accent: string;
  accentText: string;
  line: string;
  scrim: string;
  ring: string;
  radius: number;
  border: string;
  shadow: string;
  buttonRadius: number;
  buttonHeight: number;
  titleSize: number;
  bodySize: number;
  weight: number;
  titleWeight: number;
  prefer: Placement[];
  className?: string;
  corner?: boolean;
}

export interface TourLabels {
  next: string;
  back: string;
  skip: string;
  done: string;
  stepOf: (n: number, total: number) => string;
}

type Placement = 'below' | 'above' | 'right' | 'left';

interface GuideTourProps {
  steps: TourStep[];
  open: boolean;
  onClose: (finished: boolean) => void;
  labels: TourLabels;
  theme: TourTheme;
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

const PAD = 6;
const GAP = 12;
const EDGE = 12;

export function tourTarget(step: TourStep): HTMLElement | null {
  const css = step.selector ?? (step.target ? `[data-tour="${step.target}"]` : '');
  return css ? document.querySelector<HTMLElement>(css) : null;
}

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function place(
  t: Box,
  pw: number,
  ph: number,
  vw: number,
  vh: number,
  prefer: Placement[],
  start: boolean,
): { x: number; y: number } {
  const alongX = start ? t.x : t.x + t.w / 2 - pw / 2;
  const clampX = (x: number) => Math.min(Math.max(x, EDGE), vw - pw - EDGE);
  const clampY = (y: number) => Math.min(Math.max(y, EDGE), vh - ph - EDGE);
  for (const p of prefer) {
    if (p === 'below' && t.y + t.h + GAP + ph <= vh - EDGE) return { x: clampX(alongX), y: t.y + t.h + GAP };
    if (p === 'above' && t.y - GAP - ph >= EDGE) return { x: clampX(alongX), y: t.y - GAP - ph };
    if (p === 'right' && t.x + t.w + GAP + pw <= vw - EDGE)
      return { x: t.x + t.w + GAP, y: clampY(t.y + t.h / 2 - ph / 2) };
    if (p === 'left' && t.x - GAP - pw >= EDGE) return { x: t.x - GAP - pw, y: clampY(t.y + t.h / 2 - ph / 2) };
  }
  return { x: clampX(vw / 2 - pw / 2), y: vh - ph - EDGE };
}

export function tourSeen(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return true;
  }
}

export function markTourSeen(key: string) {
  try {
    localStorage.setItem(key, '1');
  } catch {
    return;
  }
}

export default function GuideTour({ steps, open, onClose, labels, theme }: GuideTourProps) {
  const [live, setLive] = useState<TourStep[] | null>(null);
  const [i, setI] = useState(0);
  const [box, setBox] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const pop = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const step = live?.[i];
  const last = live ? i === live.length - 1 : false;

  useLayoutEffect(() => {
    setI(0);
    setBox(null);
    setPos(null);
    setLive(open ? steps.filter(tourTarget) : null);
  }, [open, steps]);

  useEffect(() => {
    if (open && live && live.length === 0) onClose(true);
  }, [open, live, onClose]);

  const measure = useCallback(() => {
    if (!step) return;
    const el = tourTarget(step);
    if (!el) return;
    const r = screenBox(el);
    setBox({ x: r.left - PAD, y: r.top - PAD, w: r.width + PAD * 2, h: r.height + PAD * 2 });
  }, [step]);

  useLayoutEffect(() => {
    if (!step) return;
    const el = tourTarget(step);
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    measure();
  }, [step, measure]);

  useEffect(() => {
    if (!step) return;
    let raf = 0;
    const later = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    window.addEventListener('resize', later);
    window.addEventListener('scroll', later, true);
    const el = tourTarget(step);
    const ro = typeof ResizeObserver !== 'undefined' && el ? new ResizeObserver(later) : null;
    if (el) ro?.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', later);
      window.removeEventListener('scroll', later, true);
      ro?.disconnect();
    };
  }, [step, measure]);

  useLayoutEffect(() => {
    if (!box || !pop.current) return;
    const scale = pageScale();
    const vw = window.innerWidth / scale;
    const vh = window.innerHeight / scale;
    setPos(place(box, pop.current.offsetWidth, pop.current.offsetHeight, vw, vh, theme.prefer, Boolean(theme.corner)));
  }, [box, i, theme.prefer, theme.corner]);

  useEffect(() => {
    if (pos) primary.current?.focus({ preventScroll: true });
  }, [pos, i]);

  if (!open || !live || !step) return null;

  const go = (n: number) => {
    setPos(null);
    setI(n);
  };
  const next = () => (last ? onClose(true) : go(i + 1));
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose(false);
    } else if (e.key === 'Tab' && pop.current) {
      const items = [...pop.current.querySelectorAll<HTMLElement>('button')].filter(
        (b) => b.style.visibility !== 'hidden',
      );
      const at = items.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      items[(at + (e.shiftKey ? items.length - 1 : 1)) % items.length]?.focus();
    }
  };

  const motion = reduced() ? 'none' : 'transform 200ms ease, opacity 200ms ease';
  const btn: CSSProperties = {
    height: theme.buttonHeight,
    padding: '0 16px',
    borderRadius: theme.buttonRadius,
    fontFamily: theme.font,
    fontWeight: theme.titleWeight,
    fontSize: theme.bodySize,
    lineHeight: 1.6,
    cursor: 'pointer',
    boxSizing: 'border-box',
  };

  return createPortal(
    <div className={theme.className} style={{ position: 'fixed', inset: 0, zIndex: 1000 }}>
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0 }} />
      {box ? (
        <div
          aria-hidden="true"
          data-testid="tour-spot"
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: box.w,
            height: box.h,
            transform: `translate(${box.x}px, ${box.y}px)`,
            borderRadius: theme.radius,
            boxShadow: `0 0 0 3px ${theme.ring}, 0 0 0 200vmax ${theme.scrim}`,
            pointerEvents: 'none',
            transition: motion,
          }}
        />
      ) : null}
      <div
        ref={pop}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-title"
        aria-describedby="tour-body"
        data-testid="tour-popover"
        onKeyDown={onKey}
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: `min(${theme.corner ? 360 : 340}px, calc(100vw - ${EDGE * 2}px))`,
          boxSizing: 'border-box',
          padding: theme.corner ? '20px 24px' : 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          background: theme.surface,
          color: theme.ink,
          border: theme.border,
          borderRadius: theme.radius,
          boxShadow: theme.shadow,
          fontFamily: theme.font,
          fontWeight: theme.weight,
          transform: `translate(${pos?.x ?? 0}px, ${pos?.y ?? 0}px)`,
          opacity: pos ? 1 : 0,
          transition: pos ? motion : 'none',
        }}
      >
        <div
          style={{
            color: theme.muted,
            fontSize: Math.max(14, theme.bodySize - 2),
            lineHeight: 1.6,
            fontVariantNumeric: 'tabular-nums',
          }}
        >
          {labels.stepOf(i + 1, live.length)}
        </div>
        <h2
          id="tour-title"
          style={{ margin: 0, fontSize: theme.titleSize, fontWeight: theme.titleWeight, lineHeight: 1.6 }}
        >
          {step.title}
        </h2>
        <p id="tour-body" style={{ margin: 0, fontSize: theme.bodySize, lineHeight: 1.6 }}>
          {step.body}
        </p>
        {theme.corner ? (
          <button
            type="button"
            aria-label={labels.skip}
            title={labels.skip}
            onClick={() => onClose(false)}
            style={{
              position: 'absolute',
              top: 12,
              right: 12,
              width: 44,
              height: 44,
              padding: 0,
              border: 0,
              borderRadius: theme.buttonRadius,
              background: 'transparent',
              color: theme.ink,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <svg
              aria-hidden="true"
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        ) : null}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: theme.corner ? 'space-between' : undefined,
            gap: 8,
            marginTop: 4,
          }}
        >
          {theme.corner ? null : (
            <button
              type="button"
              onClick={() => onClose(false)}
              style={{
                ...btn,
                padding: '0 4px',
                border: 0,
                background: 'transparent',
                color: theme.muted,
                marginRight: 'auto',
              }}
            >
              {labels.skip}
            </button>
          )}
          <button
            type="button"
            onClick={() => go(i - 1)}
            disabled={i === 0}
            style={{
              ...btn,
              minWidth: 92,
              border: `1px solid ${theme.line}`,
              background: theme.surface,
              color: theme.ink,
              opacity: i === 0 ? 0.5 : 1,
              visibility: theme.corner && i === 0 ? 'hidden' : 'visible',
              cursor: i === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            {labels.back}
          </button>
          <button
            ref={primary}
            type="button"
            onClick={next}
            style={{
              ...btn,
              minWidth: theme.corner ? 128 : 104,
              border: `1px solid ${theme.accent}`,
              background: theme.accent,
              color: theme.accentText,
            }}
          >
            {last ? labels.done : labels.next}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
