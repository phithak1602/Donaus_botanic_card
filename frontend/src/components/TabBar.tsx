// <TabBar active="map|cards|duel|rewards|me"> from design/screens/TabBar.dc.html
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { cream, forest, gold, goldDeep } from '@/theme/themeA';

export type TabId = 'map' | 'cards' | 'duel' | 'rewards' | 'me';

const DEFS: { id: TabId; label: string; href: string; icon: string }[] = [
  { id: 'map', label: 'common_map', href: '/map', icon: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14' },
  { id: 'cards', label: 'common_cards', href: '/cards', icon: 'M4 6h11v14H4zM8 3h12v14' },
  { id: 'duel', label: 'common_duel', href: '/duel', icon: 'M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M9.5 17.5 21 6V3h-3L6.5 14.5M11 19l-6-6' },
  { id: 'rewards', label: 'common_rewards', href: '/rewards', icon: 'M4 10h16v10H4zM3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0' },
  { id: 'me', label: 'tabbar_me', href: '/me', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1-4 4-6 8-6s7 2 8 6' },
];

/** Stays at the bottom of the screen (sticky in the page's FitScreen frame) when the page above it is longer than the
 *  screen; where the page fits it sits at the end as in the design. Pages that wrap it in a box make the box sticky. */
export const TAB_BAR_STICKY: React.CSSProperties = { position: 'sticky', bottom: 0, zIndex: 20 };

export function TabBar({ active = 'map', style }: { active?: TabId; style?: React.CSSProperties }) {
  const { t } = useTranslation();
  return (
    <nav
      data-sfx="nav"
      aria-label={t('tabbar_main_menu')}
      style={{ width: 'calc(100% - 20px)', height: 76, margin: '0 10px calc(12px + env(safe-area-inset-bottom))', boxSizing: 'border-box', background: forest, borderRadius: 24, border: `3px solid ${gold}`, boxShadow: '0 -4px 18px rgba(0,0,0,0.3)', display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', alignItems: 'center', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", ...TAB_BAR_STICKY, bottom: 'calc(12px + env(safe-area-inset-bottom))', ...style }}
    >
      {DEFS.map((d) => {
        const on = d.id === active;
        return (
          <Link
            key={d.id}
            to={d.href}
            data-tour={`tab-${d.id}`}
            aria-current={on ? 'page' : undefined}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0, height: '100%', minHeight: 48, justifyContent: 'flex-end', paddingBottom: 6, boxSizing: 'border-box', textDecoration: 'none', color: cream, fontSize: 14, fontWeight: 700 }}
          >
            <span
              style={{ width: 46, height: 46, transform: on ? 'translateY(-14px)' : 'none', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: on ? gold : 'transparent', border: on ? `3px solid ${cream}` : '3px solid transparent', boxShadow: on ? `0 3px 0 ${goldDeep}` : 'none', boxSizing: 'border-box' }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={on ? forest : cream} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={d.icon} />
              </svg>
            </span>
            <span style={{ color: on ? gold : cream }}>{t(d.label)}</span>
          </Link>
        );
      })}
    </nav>
  );
}
