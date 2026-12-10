// Back to the first page (Main) from the tab-bar pages (owner, 2026-12-08: "from the map or any other page, a
// button back to the first page"): a house in the top-left corner, the same size as the pages' back buttons.
import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { R } from '@/app/paths';

const DARK = '#0E2419';

export function HomeButton({ style }: { style?: CSSProperties }) {
  const { t } = useTranslation();
  return (
    <Link
      to={R.Main}
      aria-label={t('common_home')}
      data-testid="home-button"
      data-sfx="nav"
      style={{ width: 48, height: 48, flexShrink: 0, borderRadius: 16, background: '#FFFDF8', border: `3px solid ${DARK}`, boxSizing: 'border-box', boxShadow: `0 4px 0 ${DARK}`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1B3B2B', ...style }}
    >
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5.5 10.5V20h13v-9.5L12 5z" fill="#E8C95A" />
        <path d="M3 12 12 4l9 8" />
        <path d="M10 20v-5h4v5" fill="#FFFDF8" />
      </svg>
    </Link>
  );
}
