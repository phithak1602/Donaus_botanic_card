import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { pageScale, screenBox } from '@/app/pageScale';
import { C, NUM, RADIUS, T, W } from '../ui';
import { columnScale } from './chartScale';
import type { ColumnItem } from './ColumnChart';

export interface LineChartProps {
  label: string;
  items: readonly ColumnItem[];
  format?: (value: number) => string;
  height?: number;
  selected?: string;
  onPick?: (key: string) => void;
  tipLabel?: (item: ColumnItem) => string;
}

const plain = (v: number) => v.toLocaleString('en-US');
const VALUE_ROW = 30;
const LABEL_ROW = 30;
const TICK_CHAR = 9;
const MARKER_SLOT = 16;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

export function lineTicks(highest: number): number[] {
  if (highest <= 0) return [0, 1];
  for (let k = 1; ; k *= 10) {
    for (const m of [1, 2, 5]) {
      const step = m * k;
      const count = Math.ceil(highest / step);
      if (count <= 3) return Array.from({ length: count + 1 }, (_, i) => i * step);
    }
  }
}

const ownLabel = (it: ColumnItem) => it.label;

export function LineChart({
  label,
  items,
  format = plain,
  height = 160,
  selected,
  onPick,
  tipLabel = ownLabel,
}: LineChartProps) {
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

  const { ticks, peak, labelChars, valueChars } = useMemo(() => {
    const highest = items.reduce((m, it) => Math.max(m, it.value), 0);
    return {
      ticks: lineTicks(highest),
      peak: highest > 0 ? items.findIndex((it) => it.value === highest) : -1,
      labelChars: items.reduce((m, it) => Math.max(m, it.label.length), 1),
      valueChars: items.reduce((m, it) => Math.max(m, plain(it.value).length), 1),
    };
  }, [items]);

  const n = items.length;
  const top = ticks[ticks.length - 1];
  const axis = plain(top).length * TICK_CHAR + 12;
  const plotWidth = Math.max(1, width - axis);
  const scale = columnScale(n, plotWidth, labelChars, valueChars);
  const x = (i: number) => axis + (i + 0.5) * scale.slot;
  const y = (v: number) => VALUE_ROW + height - (v / top) * height;
  const base = y(0);
  const line = items.map((it, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(it.value).toFixed(1)}`).join(' ');
  const area = n > 1 ? `${line} L${x(n - 1).toFixed(1)} ${base} L${x(0).toFixed(1)} ${base} Z` : '';
  const markers = scale.slot >= MARKER_SLOT;
  const current = at !== null && at < n ? items[at] : null;
  const tip = current ? tipLabel(current) : '';
  const tipWidth = current ? Math.min(width, Math.max(96, (tip.length + 1) * 9 + 24)) : 96;
  const chosen = selected === undefined ? -1 : items.findIndex((it) => it.key === selected);

  const point = (e: PointerEvent<HTMLDivElement>) => {
    const left = screenBox(e.currentTarget).left;
    if (n) setAt(clamp(Math.floor((e.clientX / pageScale() - left - axis) / scale.slot), 0, n - 1));
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const now = at ?? n - 1;
    if ((e.key === 'Enter' || e.key === ' ') && onPick && n) {
      e.preventDefault();
      onPick(items[now].key);
      return;
    }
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
        aria-label={`${label} กดลูกศรซ้ายขวาเพื่อดูทีละจุด${onPick ? ' กด Enter เพื่อเลือกจุดนั้น' : ''}`}
        tabIndex={0}
        onPointerMove={point}
        onPointerDown={point}
        onClick={() => {
          if (onPick && at !== null && at < n) onPick(items[at].key);
        }}
        onPointerLeave={(e) => {
          if (e.pointerType !== 'touch' && document.activeElement !== e.currentTarget) setAt(null);
        }}
        onFocus={() => setAt((v) => v ?? n - 1)}
        onBlur={() => setAt(null)}
        onKeyDown={onKey}
        style={{
          position: 'relative',
          height: VALUE_ROW + height + LABEL_ROW,
          borderRadius: RADIUS.sm,
          cursor: onPick ? 'pointer' : undefined,
        }}
      >
        {ticks.map((t) => (
          <div
            key={t}
            aria-hidden="true"
            style={{
              ...NUM,
              position: 'absolute',
              left: 0,
              width: axis - 12,
              top: y(t) - 11,
              textAlign: 'right',
              fontSize: T.sm,
              lineHeight: '22px',
              color: C.muted,
            }}
          >
            {plain(t)}
          </div>
        ))}
        <svg
          aria-hidden="true"
          width={width}
          height={VALUE_ROW + height + LABEL_ROW}
          style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}
        >
          {ticks.map((t) => (
            <line key={t} x1={axis} x2={width} y1={y(t)} y2={y(t)} stroke={C.line} strokeWidth={1} />
          ))}
          {current && at !== null ? (
            <line
              x1={x(at)}
              x2={x(at)}
              y1={VALUE_ROW}
              y2={base}
              stroke={C.muted}
              strokeWidth={1}
              strokeDasharray="4 4"
            />
          ) : null}
          {area ? <path d={area} fill={C.column} fillOpacity={0.35} /> : null}
          <path
            data-line=""
            d={line}
            fill="none"
            stroke={C.columnHot}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {chosen >= 0 ? (
            <line
              data-selected={items[chosen].key}
              x1={x(chosen)}
              x2={x(chosen)}
              y1={y(items[chosen].value)}
              y2={base}
              stroke={C.columnHot}
              strokeWidth={2}
            />
          ) : null}
          {items.map((it, i) => {
            const strong = i === peak || i === at || i === chosen;
            if (!markers && !strong && n > 1) return null;
            return (
              <circle
                key={it.key}
                cx={x(i)}
                cy={y(it.value)}
                r={strong ? 6 : 4}
                fill={strong ? C.columnHot : C.white}
                stroke={strong ? C.white : C.columnHot}
                strokeWidth={2}
              />
            );
          })}
        </svg>
        {peak >= 0 ? (
          <div
            aria-hidden="true"
            data-peak={items[peak].key}
            style={{
              ...NUM,
              position: 'absolute',
              left: clamp(x(peak) - 40, 0, width - 80),
              width: 80,
              top: y(items[peak].value) - 34,
              textAlign: 'center',
              fontSize: T.md,
              fontWeight: W.strong,
              lineHeight: 1.6,
              color: C.ink,
              opacity: current ? 0 : 1,
            }}
          >
            {plain(items[peak].value)}
          </div>
        ) : null}
        {items.map((it, i) =>
          scale.showsLabel(i) ? (
            <div
              key={it.key}
              aria-hidden="true"
              style={{
                ...NUM,
                position: 'absolute',
                left: clamp(x(i) - scale.labelWidth / 2, axis, width - scale.labelWidth),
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
          ) : null,
        )}
        <div
          role="status"
          style={{
            ...NUM,
            position: 'absolute',
            top: 0,
            left: current && at !== null ? clamp(x(at) - tipWidth / 2, 0, width - tipWidth) : 0,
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
              <span style={{ whiteSpace: 'nowrap' }}>{tip}</span>{' '}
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
                <th scope="row">{tipLabel(it)}</th>
                <td>{format(it.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
