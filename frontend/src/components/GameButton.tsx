// Game-style buttons: look A (gold or green rim + hard shadow). Primary has the running shine and pulse.
import { Link } from 'react-router';
import type { CSSProperties, ElementType, ReactNode } from 'react';
import { creamA, dangerButton, forest, goldButton, goldPill, lineOnCream, listRow, mutedOnCream, primaryButton, secondaryButton } from '@/theme/themeA';

type Variant = 'primary' | 'secondary' | 'gold' | 'danger';
const VARIANT: Record<Variant, CSSProperties> = {
  primary: primaryButton,
  secondary: { ...secondaryButton, boxShadow: `0 4px 0 ${lineOnCream}` },
  gold: goldButton,
  danger: dangerButton,
};

export interface GameButtonProps {
  children: ReactNode;
  variant?: Variant;
  to?: string;
  onClick?: () => void;
  disabled?: boolean;
  height?: number;
  fontSize?: number;
  shine?: boolean;
  pulse?: boolean;
  type?: 'button' | 'submit';
  style?: CSSProperties;
  ariaLabel?: string;
}

export function GameButton({ children, variant = 'primary', to, onClick, disabled, height = 64, fontSize = 22, shine, pulse, type = 'button', style, ariaLabel }: GameButtonProps) {
  const st: CSSProperties = {
    position: 'relative',
    overflow: 'hidden',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    ...VARIANT[variant],
    width: '100%',
    height,
    borderRadius: height >= 60 ? 20 : 16,
    ...(disabled ? { background: lineOnCream, color: mutedOnCream, borderColor: lineOnCream, boxShadow: 'none' } : null),
    fontSize,
    textDecoration: 'none',
    boxSizing: 'border-box',
    fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
    animation: pulse && !disabled ? 'pulse 1.6s ease-in-out infinite' : undefined,
    cursor: disabled ? 'not-allowed' : 'pointer',
    ...style,
  };
  const inner = (
    <>
      {shine && !disabled ? (
        <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: '40%', background: `linear-gradient(105deg, transparent, ${creamA(0.5)}, transparent)`, animation: 'shine 2.6s ease-in-out infinite' }} />
      ) : null}
      {children}
    </>
  );
  if (to && !disabled)
    return (
      <Link to={to} style={st} aria-label={ariaLabel} onClick={onClick}>
        {inner}
      </Link>
    );
  return (
    <button type={type} style={st} onClick={onClick} disabled={disabled} aria-label={ariaLabel}>
      {inner}
    </button>
  );
}

/** Cream surface with a gold border and hard shadow. */
export function Panel({ children, style, as: As = 'div' }: { children: ReactNode; style?: CSSProperties; as?: ElementType }) {
  return (
    <As style={{ ...listRow, color: forest, borderRadius: 22, padding: 16, ...style }}>
      {children}
    </As>
  );
}

/** 50×50 back button, top left. */
export function BackButton({ to, onClick, label, style }: { to?: string; onClick?: () => void; label: string; style?: CSSProperties }) {
  const st: CSSProperties = { ...goldPill, width: 50, height: 50, flexShrink: 0, borderRadius: 16, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 0, ...style };
  const icon = (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke={forest} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
  if (to)
    return (
      <Link to={to} aria-label={label} style={st}>
        {icon}
      </Link>
    );
  return (
    <button type="button" aria-label={label} onClick={onClick} style={st}>
      {icon}
    </button>
  );
}
