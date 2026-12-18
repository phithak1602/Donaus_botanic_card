import { useId, type CSSProperties, type ReactNode } from 'react';
import { C, CARD_SHADOW, RADIUS, T, W } from '../ui';

export const cardStyle: CSSProperties = {
  background: C.white,
  border: '1px solid transparent',
  borderRadius: RADIUS.lg,
  boxShadow: CARD_SHADOW,
  padding: 24,
  boxSizing: 'border-box',
  minWidth: 0,
};

export const h2Style: CSSProperties = { margin: 0, fontWeight: W.black, fontSize: T.lg, lineHeight: 1.6, color: C.ink };

export interface CardProps {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  tone?: 'default' | 'alert';
  id?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

export function Card({ title, subtitle, actions, tone = 'default', id, style, children }: CardProps) {
  const headingId = useId();
  const alert = tone === 'alert';
  return (
    <section
      id={id}
      aria-labelledby={title ? headingId : undefined}
      style={{
        ...cardStyle,
        ...(alert ? { background: C.dangerBg, borderColor: C.dangerLine } : null),
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
        ...style,
      }}
    >
      {title || actions ? (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            {title ? (
              <h2 id={headingId} style={h2Style}>
                {title}
              </h2>
            ) : null}
            {subtitle ? <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>{subtitle}</div> : null}
          </div>
          {actions ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>{actions}</div>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
