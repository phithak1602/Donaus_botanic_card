import type { ButtonHTMLAttributes, CSSProperties } from 'react';
import { C, RADIUS, SANS, T, W } from '../ui';

export type ButtonVariant = 'primary' | 'secondary' | 'accent' | 'danger' | 'ghost';
export type ButtonSize = 'md' | 'sm';

const TONE: Record<ButtonVariant, CSSProperties> = {
  primary: { background: C.green, color: C.white, border: '1px solid transparent' },
  accent: { background: C.green, color: C.white, border: '1px solid transparent' },
  secondary: { background: C.white, color: C.label, border: `1px solid ${C.line}` },
  danger: { background: C.danger, color: C.white, border: '1px solid transparent' },
  ghost: { background: 'transparent', color: C.green, border: '1px solid transparent' },
};

export function buttonClass(variant: ButtonVariant = 'secondary'): string {
  return `adm-btn adm-btn-${variant === 'accent' ? 'primary' : variant}`;
}

export function buttonStyle(
  variant: ButtonVariant = 'secondary',
  size: ButtonSize = 'md',
  disabled = false,
): CSSProperties {
  return {
    ...TONE[variant],
    height: size === 'md' ? 44 : 36,
    padding: size === 'md' ? '0 20px' : '0 12px',
    borderRadius: RADIUS.sm,
    fontFamily: SANS,
    fontWeight: W.strong,
    fontSize: size === 'md' ? T.md : T.sm,
    lineHeight: 1.6,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    boxSizing: 'border-box',
    whiteSpace: 'nowrap',
    textDecoration: 'none',
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.5 : 1,
    transition: 'background-color 150ms, color 150ms, opacity 150ms',
  };
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  busy?: boolean;
}

export function Button({
  variant = 'secondary',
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
  return (
    <button
      {...rest}
      type={type}
      disabled={off}
      aria-busy={busy || undefined}
      className={className ? `${buttonClass(variant)} ${className}` : buttonClass(variant)}
      style={{ ...buttonStyle(variant, size, off), ...style }}
    >
      {children}
    </button>
  );
}
