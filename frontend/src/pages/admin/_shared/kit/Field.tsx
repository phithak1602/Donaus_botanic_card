import type { CSSProperties, ReactNode } from 'react';
import { C, T, W, field } from '../ui';

export const inputStyle: CSSProperties = { ...field, lineHeight: 1.6 };
export const labelTextStyle: CSSProperties = { fontSize: T.sm, fontWeight: W.regular, color: C.label, lineHeight: 1.6 };

export interface FieldProps {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  reserveError?: boolean;
  style?: CSSProperties;
  children: ReactNode;
}

export function Field({ label, hint, error, reserveError = false, style, children }: FieldProps) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, ...style }}>
      <span style={labelTextStyle}>{label}</span>
      {children}
      {hint ? <span style={{ fontSize: T.xs, color: C.muted, lineHeight: 1.6 }}>{hint}</span> : null}
      {error || reserveError ? (
        <span
          role={error ? 'alert' : undefined}
          style={{ minHeight: 23, fontSize: T.sm, fontWeight: W.strong, color: C.danger, lineHeight: 1.6 }}
        >
          {error}
        </span>
      ) : null}
    </label>
  );
}
