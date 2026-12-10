// Game-style buttons: 3px ink border + hard shadow (docs/10). Primary has the running shine and pulse.
import { Link } from 'react-router';
import type { CSSProperties, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'gold' | 'danger';
const COLORS: Record<Variant, { bg: string; fg: string; ts?: string }> = {
  primary: { bg: '#2F7D4A', fg: '#FFFFFF', ts: '0 2px 0 #1B5A33' },
  secondary: { bg: '#FFFDF8', fg: '#1B3B2B' },
  gold: { bg: '#E8C95A', fg: '#1B3B2B' },
  danger: { bg: '#C8553D', fg: '#FFFFFF' },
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
  const c = COLORS[variant];
  const st: CSSProperties = {
    position: 'relative',
    overflow: 'hidden',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    height,
    borderRadius: height >= 60 ? 22 : 18,
    background: disabled ? '#B9C2BB' : c.bg,
    color: c.fg,
    fontWeight: 900,
    fontSize,
    border: '3px solid #0E2419',
    boxShadow: `0 ${height >= 60 ? 7 : 5}px 0 #0E2419`,
    textShadow: c.ts,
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
        <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, width: '40%', background: 'linear-gradient(105deg, transparent, rgba(255, 255, 255, 0.5), transparent)', animation: 'shine 2.6s ease-in-out infinite' }} />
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

/** Rounded paper box with ink border and hard shadow. */
export function Panel({ children, style, as: As = 'div' }: { children: ReactNode; style?: CSSProperties; as?: any }) {
  return (
    <As style={{ background: '#FFFDF8', border: '3px solid #0E2419', borderRadius: 22, boxShadow: '0 5px 0 #0E2419', padding: 16, boxSizing: 'border-box', ...style }}>
      {children}
    </As>
  );
}

/** 50×50 back button, top left (docs/10). */
export function BackButton({ to, onClick, label, style }: { to?: string; onClick?: () => void; label: string; style?: CSSProperties }) {
  const st: CSSProperties = { width: 50, height: 50, flexShrink: 0, borderRadius: 16, border: '3px solid #0E2419', background: '#FFFDF8', boxShadow: '0 4px 0 #0E2419', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box', padding: 0, ...style };
  const icon = (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1B3B2B" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
