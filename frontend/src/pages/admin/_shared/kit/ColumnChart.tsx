import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { pageScale, screenBox } from '@/app/pageScale';
import { C, NUM, RADIUS, T, W } from '../ui';
import { columnScale } from './chartScale';

export interface ColumnItem {
  key: string;
  label: string;
  value: number;
  hot?: boolean;
}

export interface ColumnChartProps {
  label: string;
  items: readonly ColumnItem[];
  format?: (value: number) => string;
  height?: number;
}

const plain = (v: number) => v.toLocaleString('en-US');
const VALUE_ROW = 28;
const LABEL_ROW = 30;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

export function ColumnChart({ label, items, format = plain, height = 160 }: ColumnChartProps) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [at, setAt] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = () => {
      if (el.clientWidth) setWidth(el.clientWidth);
    };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const { top, hot, labelChars, valueChars } = useMemo(() => {
    const highest = items.reduce((m, it) => Math.max(m, it.value), 0);
    const chosen = items.some((it) => it.hot);
    const peak = highest > 0 ? items.findIndex((it) => it.value === highest) : -1;
    return {
      top: highest,
      hot: (i: number) => (chosen ? Boolean(items[i].hot) : i === peak),
      labelChars: items.reduce((m, it) => Math.max(m, it.label.length), 1),
      valueChars: items.reduce((m, it) => Math.max(m, plain(it.value).length), 1),
    };
  }, [items]);

  const n = items.length;
  const scale = columnScale(n, width, labelChars, valueChars);
  const center = (i: number) => (i + 0.5) * scale.slot;
  const current = at !== null && at < n ? items[at] : null;
  const tipWidth = current ? Math.min(width, Math.max(96, (current.label.length + 1) * 9 + 24)) : 96;

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const left = screenBox(e.currentTarget).left;
    if (n) setAt(clamp(Math.floor((e.clientX / pageScale() - left) / scale.slot), 0, n - 1));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const now = at ?? n - 1;
    const next: Record<string, number> = {
      ArrowLeft: Math.max(0, now - 1),
      ArrowRight: Math.min(n - 1, now + 1),
      Home: 0,
      End: n - 1,
    };
    if (next[e.key] === undefined || !n) return;
    e.preventDefault();
    setAt(next[e.key]);
  };

  return (
    <div style={{ position: 'relative', minWidth: 0 }}>
      <div
        ref={box}
        role="group"
        aria-label={`${label} กดลูกศรซ้ายขวาเพื่อดูทีละแท่ง`}
        tabIndex={0}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={(e) => {
          if (e.pointerType !== 'touch' && document.activeElement !== e.currentTarget) setAt(null);
        }}
        onFocus={() => setAt((v) => v ?? n - 1)}
        onBlur={() => setAt(null)}
        onKeyDown={onKey}
        style={{ position: 'relative', height: VALUE_ROW + height + LABEL_ROW, borderRadius: RADIUS.sm }}
      >
        {items.map((it, i) => {
          const zero = it.value <= 0;
          const strong = !zero && hot(i);
          return (
            <div key={it.key} aria-hidden="true">
              {scale.showsValues ? (
                <div
                  style={{
                    ...NUM,
                    position: 'absolute',
                    left: i * scale.slot,
                    width: scale.slot,
                    bottom: LABEL_ROW + (zero ? 3 : Math.max(3, (it.value * height) / top)),
                    textAlign: 'center',
                    fontSize: T.md,
                    fontWeight: W.strong,
                    lineHeight: 1.6,
                    color: C.ink,
                  }}
                >
                  {plain(it.value)}
                </div>
              ) : null}
              <div
                data-hot={strong ? it.key : undefined}
                style={{
                  position: 'absolute',
                  left: center(i) - scale.bar / 2,
                  bottom: LABEL_ROW,
                  width: scale.bar,
                  height: zero ? 3 : Math.max(3, (it.value * height) / top),
                  borderRadius: scale.bar >= 8 ? '4px 4px 0 0' : 0,
                  background: zero ? C.line : strong ? C.columnHot : C.column,
                  boxShadow: i === at ? `0 0 0 2px ${C.white}, 0 0 0 4px ${C.columnHot}` : 'none',
                }}
              />
              {scale.showsLabel(i) ? (
                <div
                  style={{
                    ...NUM,
                    position: 'absolute',
                    left: clamp(center(i) - scale.labelWidth / 2, 0, width - scale.labelWidth),
                    width: scale.labelWidth,
                    bottom: 0,
                    textAlign: 'center',
                    fontSize: T.sm,
                    lineHeight: 1.6,
                    color: C.muted,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {it.label}
                </div>
              ) : null}
            </div>
          );
        })}
        <div
          role="status"
          style={{
            ...NUM,
            position: 'absolute',
            top: 0,
            left: current && at !== null ? clamp(center(at) - tipWidth / 2, 0, width - tipWidth) : 0,
            width: tipWidth,
            boxSizing: 'border-box',
            padding: '6px 12px',
            borderRadius: RADIUS.sm,
            background: C.tooltipBg,
            color: C.white,
            fontSize: T.sm,
            lineHeight: 1.6,
            textAlign: 'center',
            opacity: current ? 1 : 0,
            pointerEvents: 'none',
            zIndex: 2,
          }}
        >
          {current ? (
            <>
              <span style={{ whiteSpace: 'nowrap' }}>{current.label}</span>{' '}
              <span style={{ fontWeight: W.strong, whiteSpace: 'nowrap' }}>{format(current.value)}</span>
            </>
          ) : null}
        </div>
      </div>
      <div className="sr-only">
        <table aria-label={label}>
          <tbody>
            {items.map((it) => (
              <tr key={it.key}>
                <th scope="row">{it.label}</th>
                <td>{format(it.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
