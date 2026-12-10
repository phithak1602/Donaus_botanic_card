// <TabBar active="map|cards|duel|rewards|me"> from design/screens/TabBar.dc.html
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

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
      style={{ width: '100%', minHeight: 84, paddingBottom: 'env(safe-area-inset-bottom)', boxSizing: 'border-box', background: '#1B3B2B', borderRadius: '26px 26px 0 0', borderTop: '3px solid #0E2419', display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', padding: '6px 6px 12px', fontFamily: "Prompt, 'Noto Sans SC', sans-serif", ...TAB_BAR_STICKY, ...style }}
    >
      {DEFS.map((d) => {
        const on = d.id === active;
        return (
          <Link
            key={d.id}
            to={d.href}
            aria-current={on ? 'page' : undefined}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: 2, textDecoration: 'none', color: on ? '#E8C95A' : '#CFE0D2', fontSize: 13, fontWeight: on ? 900 : 600 }}
          >
            <span
              style={{ width: on ? 54 : 36, height: on ? 54 : 36, marginTop: on ? -26 : 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: on ? '#E8C95A' : 'transparent', border: on ? '3px solid #0E2419' : 'none', boxShadow: on ? '0 4px 0 #0E2419' : 'none', boxSizing: 'border-box' }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={on ? '#1B3B2B' : '#CFE0D2'} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <g>
                  <path d={d.icon} />
                  <animateTransform attributeName="transform" type="translate" values={on ? '0 0;0 -2;0 0' : '0 0;0 0'} dur="1.2s" repeatCount="indefinite" />
                </g>
              </svg>
            </span>
            {t(d.label)}
          </Link>
        );
      })}
    </nav>
  );
}
