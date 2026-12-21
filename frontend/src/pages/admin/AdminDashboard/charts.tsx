import { useId, useState } from 'react';
import { C, NUM, RADIUS, T, W } from '../_shared/ui';
import { fmt } from '../AdminFinance/format';

const VW = 600;
const VH = 200;
const PAD_TOP = 16;

export function niceMax(n: number): number {
  if (n <= 0) return 10;
  const p = 10 ** Math.floor(Math.log10(n));
  const f = n / p;
  const step = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
  return step * p;
}

export function hourSeries(data: { hour: number; n: number }[]): { hour: number; n: number }[] {
  const by = new Map(data.map((d) => [d.hour, d.n]));
  const hours = data.map((d) => d.hour);
  const lo = Math.min(9, ...hours);
  const hi = Math.max(16, ...hours);
  const out: { hour: number; n: number }[] = [];
  for (let h = lo; h <= hi; h++) out.push({ hour: h, n: by.get(h) ?? 0 });
  return out;
}

export function monotonePath(pts: [number, number][]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const n = pts.length;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  const m: number[] = new Array(n).fill(0);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  let path = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (pts[i + 1][0] - pts[i][0]) / 3;
    path += ` C${pts[i][0] + h},${pts[i][1] + m[i] * h} ${pts[i + 1][0] - h},${pts[i + 1][1] - m[i + 1] * h} ${pts[i + 1][0]},${pts[i + 1][1]}`;
  }
  return path;
}

const hh = (h: number) => `${String(h).padStart(2, '0')}:00 น.`;

export function HourlyChart({ data, nowHour }: { data: { hour: number; n: number }[]; nowHour: number }) {
  const gradId = useId();
  const [active, setActive] = useState<number | null>(null);
  const series = hourSeries(data);
  const max = niceMax(Math.max(0, ...series.map((s) => s.n)));
  const x = (i: number) => (series.length === 1 ? VW / 2 : (i / (series.length - 1)) * VW);
  const y = (n: number) => PAD_TOP + (1 - n / max) * (VH - PAD_TOP);
  const past = series.filter((s) => s.hour <= nowHour);
  const pts = past.map((s, i): [number, number] => [x(i), y(s.n)]);
  const end = pts.length ? pts[pts.length - 1] : null;
  const line = monotonePath(pts);
  const area = end ? `${line} L${end[0]},${VH} L0,${VH} Z` : '';
  const cur = active == null ? null : series[active];
  const step = series.length > 6 ? 2 : 1;

  if (data.length === 0)
    return (
      <div
        style={{
          height: VH + 32,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: C.muted,
          fontSize: T.sm,
          lineHeight: 1.6,
          background: C.subtle,
          borderRadius: RADIUS.md,
        }}
      >
        ยังไม่มีผู้เริ่มเล่นวันนี้
      </div>
    );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', gap: 12 }}>
        <div
          aria-hidden="true"
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            height: VH,
            paddingTop: PAD_TOP - 11,
            boxSizing: 'border-box',
            fontSize: T.xs,
            color: C.muted,
            textAlign: 'right',
            minWidth: 32,
            ...NUM,
          }}
        >
          <span style={{ lineHeight: '22px' }}>{fmt(max)}</span>
          <span style={{ lineHeight: '22px' }}>{fmt(max / 2)}</span>
          <span style={{ lineHeight: '22px', transform: 'translateY(11px)' }}>0</span>
        </div>
        <div style={{ position: 'relative', flex: '1 1 auto', height: VH }} onMouseLeave={() => setActive(null)}>
          <svg
            aria-hidden="true"
            viewBox={`0 0 ${VW} ${VH}`}
            preserveAspectRatio="none"
            width="100%"
            height={VH}
            style={{ display: 'block', overflow: 'visible' }}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={C.chartFill} stopOpacity={0.28} />
                <stop offset="100%" stopColor={C.chartFill} stopOpacity={0} />
              </linearGradient>
            </defs>
            {[0, 0.5, 1].map((f) => (
              <line
                key={f}
                x1={0}
                x2={VW}
                y1={y(max * f)}
                y2={y(max * f)}
                stroke={C.line}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
                strokeDasharray={f === 0 ? undefined : '4 4'}
              />
            ))}
            <path d={area} fill={`url(#${gradId})`} />
            <path
              d={line}
              fill="none"
              stroke={C.chartLine}
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
            {active != null ? (
              <line
                x1={pts[active][0]}
                x2={pts[active][0]}
                y1={PAD_TOP}
                y2={VH}
                stroke={C.field}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ) : null}
          </svg>
          <div style={{ position: 'absolute', inset: 0, display: 'flex' }}>
            {series.map((s, i) => (
              <div key={s.hour} style={{ flex: '1 1 0' }} onMouseEnter={() => setActive(i < past.length ? i : null)} />
            ))}
          </div>
          {end && active == null ? (
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: `${(end[0] / VW) * 100}%`,
                top: end[1],
                width: 10,
                height: 10,
                marginLeft: -5,
                marginTop: -5,
                borderRadius: RADIUS.pill,
                background: C.chartLine,
                boxShadow: `0 0 0 2px ${C.white}`,
                pointerEvents: 'none',
              }}
            />
          ) : null}
          {cur && active != null ? (
            <>
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: `${(pts[active][0] / VW) * 100}%`,
                  top: pts[active][1],
                  width: 12,
                  height: 12,
                  marginLeft: -6,
                  marginTop: -6,
                  borderRadius: RADIUS.pill,
                  background: C.chartLine,
                  boxShadow: `0 0 0 2px ${C.white}`,
                  pointerEvents: 'none',
                }}
              />
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: `${(pts[active][0] / VW) * 100}%`,
                  top: Math.max(0, pts[active][1] - 64),
                  transform: `translateX(${active > series.length / 2 ? '-100%' : '0'})`,
                  marginLeft: active > series.length / 2 ? -10 : 10,
                  padding: '6px 12px',
                  borderRadius: RADIUS.sm,
                  background: C.tooltipBg,
                  color: C.white,
                  fontSize: T.xs,
                  lineHeight: 1.6,
                  whiteSpace: 'nowrap',
                  pointerEvents: 'none',
                  ...NUM,
                }}
              >
                {hh(cur.hour)}
                <br />
                <b style={{ fontWeight: W.black }}>{fmt(cur.n)} คน</b>
              </span>
            </>
          ) : null}
        </div>
      </div>
      <div
        aria-hidden="true"
        style={{ position: 'relative', height: 22, marginLeft: 44, fontSize: T.xs, color: C.muted, ...NUM }}
      >
        {series.map((s, i) =>
          i % step === 0 ? (
            <span
              key={s.hour}
              style={{
                position: 'absolute',
                left: `${(x(i) / VW) * 100}%`,
                transform: `translateX(${i === 0 ? '0' : i === series.length - 1 ? '-100%' : '-50%'})`,
                lineHeight: 1.6,
                whiteSpace: 'nowrap',
              }}
            >
              {String(s.hour).padStart(2, '0')}:00
            </span>
          ) : null,
        )}
      </div>
      <table aria-label="ผู้เริ่มเล่นรายชั่วโมง" className="sr-only">
        <thead>
          <tr>
            <th scope="col">ชั่วโมง</th>
            <th scope="col">ผู้เริ่มเล่น</th>
          </tr>
        </thead>
        <tbody>
          {past.map((s) => (
            <tr key={s.hour}>
              <td>{hh(s.hour)}</td>
              <td>{s.n}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface DonutPart {
  label: string;
  n: number;
  color: string;
}

export function Donut({ parts, centre, unit }: { parts: DonutPart[]; centre: string; unit: string }) {
  const size = 124;
  const stroke = 18;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const total = parts.reduce((a, p) => a + p.n, 0);
  const visible = parts.filter((p) => p.n > 0);
  const gap = visible.length > 1 ? 3 : 0;
  let offset = 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
      <div style={{ position: 'relative', width: size, height: size, flex: 'none' }}>
        <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={C.rowLine} strokeWidth={stroke} />
          {total > 0
            ? visible.map((p) => {
                const len = (p.n / total) * circ;
                const dash = Math.max(0, len - gap);
                const el = (
                  <circle
                    key={p.label}
                    cx={size / 2}
                    cy={size / 2}
                    r={r}
                    fill="none"
                    stroke={p.color}
                    strokeWidth={stroke}
                    strokeDasharray={`${dash} ${circ - dash}`}
                    strokeDashoffset={-offset}
                    transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  />
                );
                offset += len;
                return el;
              })
            : null}
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            lineHeight: 1.6,
          }}
        >
          <span style={{ fontWeight: W.black, fontSize: T.lg, color: C.ink, ...NUM }}>{centre}</span>
          <span style={{ fontSize: T.xs, color: C.muted }}>{unit}</span>
        </div>
      </div>
      <ul
        style={{
          listStyle: 'none',
          margin: 0,
          padding: 0,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          flex: '1 1 auto',
          maxWidth: 280,
          minWidth: 0,
        }}
      >
        {parts.map((p) => (
          <li key={p.label} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: T.sm, lineHeight: 1.6 }}>
            <span
              aria-hidden="true"
              style={{ width: 12, height: 12, borderRadius: 4, background: p.color, flex: 'none' }}
            />
            <span style={{ color: C.label, flex: '1 1 auto' }}>{p.label}</span>
            <span style={{ fontWeight: W.black, color: C.ink, ...NUM }}>{fmt(p.n)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
