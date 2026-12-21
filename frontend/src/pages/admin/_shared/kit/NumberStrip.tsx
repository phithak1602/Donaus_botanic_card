import type { ReactNode } from 'react';
import { C, NUM, T, W } from '../ui';
import { panelStyle } from './Panel';

export interface StripItem {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
}

export interface NumberStripProps {
  value: ReactNode;
  unit?: ReactNode;
  label: ReactNode;
  items: StripItem[];
  extra?: ReactNode;
  loading?: boolean;
}

function Waiting({ width, height }: { width: number; height: number }) {
  return (
    <span
      aria-hidden="true"
      className="bcq-skeleton"
      style={{ display: 'inline-block', width, height, borderRadius: 8, background: C.fill, verticalAlign: 'middle' }}
    />
  );
}

export function NumberStrip({ value, unit, label, items, extra, loading = false }: NumberStripProps) {
  return (
    <section
      className="admin-panel"
      data-tour="strip"
      aria-label="ตัวเลขสำคัญ"
      aria-busy={loading || undefined}
      style={{ ...panelStyle, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '24px 56px' }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: T.md, lineHeight: 1.6, color: C.mutedOnGrey }}>{label}</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, minHeight: 75 }}>
          {loading ? (
            <Waiting width={120} height={52} />
          ) : (
            <span style={{ ...NUM, fontSize: T.hero, fontWeight: W.black, color: C.ink, lineHeight: 1.25 }}>
              {value}
            </span>
          )}
          {unit ? <span style={{ fontSize: T.lg, lineHeight: 1.6, color: C.ink }}>{unit}</span> : null}
        </div>
        {extra}
      </div>
      {items.length ? (
        <div
          style={{
            flex: '1 1 480px',
            minWidth: 0,
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(150px, 100%), 1fr))',
            gap: 24,
          }}
        >
          {items.map((it, i) => (
            <div key={i} style={{ paddingLeft: 24, borderLeft: `1px solid ${C.line}`, minWidth: 0 }}>
              <div style={{ fontSize: T.sm, lineHeight: 1.6, color: C.muted }}>{it.label}</div>
              <div style={{ ...NUM, fontSize: T.num, fontWeight: W.strong, lineHeight: 1.6, color: C.ink }}>
                {loading ? <Waiting width={72} height={20} /> : it.value}
              </div>
              <div style={{ ...NUM, fontSize: T.sm, lineHeight: 1.6, minHeight: 23, color: C.muted }}>
                {loading ? null : it.sub}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </section>
  );
}
