import type { CSSProperties, ReactNode } from 'react';
import { C, RADIUS, T, W } from '../ui';

export type PillTone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

const TONE: Record<PillTone, CSSProperties> = {
  ok: { background: C.okBg, color: C.okFg },
  warn: { background: C.warnBg, color: C.warnFg },
  danger: { background: C.offBg, color: C.offFg },
  info: { background: C.infoBg, color: C.infoFg },
  neutral: { background: C.rowLine, color: C.label },
};

export interface PillProps {
  tone?: PillTone;
  title?: string;
  style?: CSSProperties;
  children: ReactNode;
}

export function Pill({ tone = 'neutral', title, style, children }: PillProps) {
  return (
    <span
      title={title}
      style={{
        ...TONE[tone],
        display: 'inline-flex',
        alignItems: 'center',
        height: 24,
        padding: '0 12px',
        borderRadius: RADIUS.pill,
        fontSize: T.sm,
        fontWeight: tone === 'neutral' ? W.regular : W.strong,
        lineHeight: 1.6,
        whiteSpace: 'nowrap',
        ...style,
      }}
    >
      {children}
    </span>
  );
}
