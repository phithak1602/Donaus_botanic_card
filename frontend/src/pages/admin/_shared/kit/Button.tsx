import type { ButtonHTMLAttributes, CSSProperties } from 'react';
import { C, RADIUS, SANS, T, W } from '../ui';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'danger' | 'ghost';
export type ButtonTone = 'soft' | 'softDanger';
export type ButtonSize = 'md' | 'sm';

const LOOK: Record<ButtonVariant | ButtonTone, CSSProperties> = {
  primary: { background: C.green, color: C.white, border: '1px solid transparent' },
  accent: { background: C.green, color: C.white, border: '1px solid transparent' },
  secondary: { background: C.white, color: C.label, border: `1px solid ${C.field}` },
  danger: { background: C.danger, color: C.white, border: '1px solid transparent' },
  ghost: { background: 'transparent', color: C.green, border: '1px solid transparent' },
  soft: { background: C.softBg, color: C.softFg, border: '1px solid transparent' },
  softDanger: { background: C.softDangerBg, color: C.softDangerFg, border: '1px solid transparent' },
};

const FILLED = new Set<string>(['primary', 'accent', 'danger']);
const OFF: CSSProperties = { background: C.line, color: C.mutedOnGrey, border: '1px solid transparent' };

export function buttonClass(variant: ButtonVariant = 'secondary', tone?: ButtonTone): string {
  return `adm-btn adm-btn-${tone ?? (variant === 'accent' ? 'primary' : variant)}`;
}

export function buttonStyle(
  variant: ButtonVariant = 'secondary',
  size: ButtonSize = 'md',
  disabled = false,
  tone?: ButtonTone,
): CSSProperties {
  const look = tone ?? variant;
  const greyed = disabled && FILLED.has(look);
  return {
    ...(greyed ? OFF : LOOK[look]),
    height: tone && size === 'md' ? 48 : 44,
    padding: size === 'md' ? '0 20px' : '0 16px',
    borderRadius: RADIUS.pill,
    fontFamily: SANS,
    fontWeight: W.strong,
    fontSize: T.md,
    lineHeight: 1.6,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    boxSizing: 'border-box',
    whiteSpace: 'nowrap',
    textDecoration: 'none',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled && !greyed ? 0.5 : 1,
    transition: 'background-color 150ms, color 150ms, opacity 150ms',
  };
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  tone?: ButtonTone;
  size?: ButtonSize;
  busy?: boolean;
}

export function Button({
  variant = 'secondary',
  tone,
  size = 'md',
  busy = false,
  disabled,
  type = 'button',
  className,
  style,
  children,
  ...rest
}: ButtonProps) {
  const off = Boolean(disabled || busy);
  const own = buttonClass(variant, tone);
  return (
    <button
      {...rest}
      type={type}
      disabled={off}
      aria-busy={busy || undefined}
      className={className ? `${own} ${className}` : own}
      style={{ ...buttonStyle(variant, size, off, tone), ...style }}
    >
      {children}
    </button>
  );
}
