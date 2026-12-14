// One page header for every app-bar page (owner, 2026-12-09: "the title is one size on the menu and another on
// History, and the layout jumps"): same button (48 px, the HomeButton's look), same gap, same title size and
// line height, so moving between pages never shifts the title. Pages give the container its 16 px top padding.
import type { CSSProperties, ReactNode } from 'react';
import { Link, type To } from 'react-router';
import { useTranslation } from 'react-i18next';
import { HomeButton } from './HomeButton';

const DARK = '#0E2419';
const INK = '#1B3B2B';

/** the title style, for pages that keep their own row (e.g. a dropdown next to the title) */
export const PAGE_TITLE: CSSProperties = { margin: 0, flex: 1, minWidth: 0, fontWeight: 900, fontSize: 26, lineHeight: '32px', overflowWrap: 'anywhere' };
export const PAGE_HEADER_ROW: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, minHeight: 48 };

export const backButtonStyle: CSSProperties = { width: 48, height: 48, flexShrink: 0, borderRadius: 16, background: '#FFFDF8', border: `3px solid ${DARK}`, boxSizing: 'border-box', boxShadow: `0 4px 0 ${DARK}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: INK, padding: 0, cursor: 'pointer' };

function Arrow() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}

/** back arrow: a link when `to` is given, otherwise a button */
export function BackButton({ to, onClick, label, style, testId }: { to?: To; onClick?: () => void; label?: string; style?: CSSProperties; testId?: string }) {
  const { t } = useTranslation();
  const aria = label ?? t('common_back');
  if (to != null)
    return (
      <Link to={to} aria-label={aria} data-sfx="nav" data-testid={testId} style={{ ...backButtonStyle, ...style }}>
        <Arrow />
      </Link>
    );
  return (
    <button type="button" aria-label={aria} data-sfx="nav" data-testid={testId} onClick={onClick} style={{ ...backButtonStyle, ...style }}>
      <Arrow />
    </button>
  );
}

export interface PageHeaderProps {
  title: ReactNode;
  /** 'home' = the house button (tab-bar pages); a route = back arrow link; a function = back arrow button; null = no button */
  back?: 'home' | To | (() => void) | null;
  backLabel?: string;
  /** things on the right of the title (pills, buttons) */
  right?: ReactNode;
  titleStyle?: CSSProperties;
  style?: CSSProperties;
  /** title element id (aria-labelledby) */
  titleId?: string;
  titleRole?: string;
}

export function PageHeader({ title, back = 'home', backLabel, right, titleStyle, style, titleId, titleRole }: PageHeaderProps) {
  return (
    <div data-testid="page-header" style={{ ...PAGE_HEADER_ROW, ...style }}>
      {back === 'home' ? <HomeButton /> : typeof back === 'function' ? <BackButton onClick={back} label={backLabel} /> : back != null ? <BackButton to={back} label={backLabel} /> : null}
      <h1 id={titleId} role={titleRole} style={{ ...PAGE_TITLE, ...titleStyle }}>
        {title}
      </h1>
      {right}
    </div>
  );
}
