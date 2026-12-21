import type { ReactNode } from 'react';
import { C, NUM, RADIUS, T, W } from '../ui';

export interface BarRowProps {
  label: ReactNode;
  value: ReactNode;
  share: number;
}

export function BarRow({ label, value, share }: BarRowProps) {
  const part = Math.min(1, Math.max(0, Number.isFinite(share) ? share : 0));
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 28, fontSize: T.md, lineHeight: 1.6 }}>
        <span style={{ flex: 1, minWidth: 0, color: C.label }}>{label}</span>
        <span style={{ ...NUM, fontWeight: W.strong, color: C.ink, whiteSpace: 'nowrap' }}>{value}</span>
      </div>
      <div
        aria-hidden="true"
        style={{ height: 6, borderRadius: RADIUS.pill, background: C.line, overflow: 'hidden', marginTop: 4 }}
      >
        <div
          data-bar=""
          style={{
            height: 6,
            borderRadius: RADIUS.pill,
            background: C.green,
            transform: `scaleX(${part})`,
            transformOrigin: 'left',
          }}
        />
      </div>
    </div>
  );
}
