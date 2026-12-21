import { useId, type CSSProperties, type ReactNode } from 'react';
import { C, RADIUS, T, W } from '../ui';

export const panelStyle: CSSProperties = {
  background: C.white,
  borderTopLeftRadius: RADIUS.lg,
  borderTopRightRadius: RADIUS.lg,
  borderBottomLeftRadius: RADIUS.lg,
  borderBottomRightRadius: RADIUS.lg,
  padding: 28,
  boxSizing: 'border-box',
  minWidth: 0,
};

export const h2Style: CSSProperties = { margin: 0, fontWeight: W.black, fontSize: T.lg, lineHeight: 1.6, color: C.ink };

export interface PanelProps {
  title?: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
  label?: string;
  attached?: boolean;
  id?: string;
  tour?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

export function Panel({ title, note, actions, label, attached = false, id, tour, style, children }: PanelProps) {
  const headingId = useId();
  return (
    <section
      id={id}
      data-tour={tour}
      className="admin-panel"
      aria-label={title ? undefined : label}
      aria-labelledby={title ? headingId : undefined}
      style={{
        ...panelStyle,
        ...(attached ? { borderTopLeftRadius: 0 } : null),
        display: 'flex',
        flexDirection: 'column',
        gap: 16,
        ...style,
      }}
    >
      {title || note || actions ? (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px 24px',
          }}
        >
          {title || note ? (
            <div style={{ minWidth: 0 }}>
              {title ? (
                <h2 id={headingId} style={h2Style}>
                  {title}
                </h2>
              ) : null}
              {note ? <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>{note}</div> : null}
            </div>
          ) : null}
          {actions ? (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                alignItems: 'center',
                minWidth: 0,
                maxWidth: '100%',
                marginLeft: title || note ? undefined : 'auto',
              }}
            >
              {actions}
            </div>
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}
