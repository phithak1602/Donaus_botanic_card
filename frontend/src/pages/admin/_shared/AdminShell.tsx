import '@fontsource/sarabun/700.css';
import '@fontsource/sarabun/800.css';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { StaffMe } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useStaffLogout, useStaffMe } from '@/api/walk';
import { C, RADIUS, ROLE_TH, SANS, T, W, errorText } from './ui';
import { Button } from './kit';
import { Icon, type IconName } from './icons';
import AdminTour from './AdminTour';

export type AdminSection =
  'dashboard' | 'cards' | 'stations' | 'shops' | 'players' | 'finance' | 'review' | 'feedback' | 'settings';

interface MenuItem {
  key: AdminSection;
  label: string;
  to: string;
  icon: IconName;
  adminOnly?: boolean;
}

const MENU: { heading: string; items: MenuItem[] }[] = [
  {
    heading: 'งานประจำวัน',
    items: [
      { key: 'dashboard', label: 'ภาพรวม', to: '/admin', icon: 'home' },
      { key: 'players', label: 'ผู้เล่นและ PIN', to: '/admin/pins', icon: 'users' },
      { key: 'review', label: 'เรื่องที่ต้องตรวจ', to: '/admin/review', icon: 'alert' },
      { key: 'feedback', label: 'ความเห็นผู้เล่น', to: '/admin/feedback', icon: 'chat' },
      { key: 'finance', label: 'การเงิน', to: '/admin/finance', icon: 'wallet', adminOnly: true },
    ],
  },
  {
    heading: 'ตั้งค่าเกม',
    items: [
      { key: 'stations', label: 'สถานีและเกม', to: '/admin/stations', icon: 'map' },
      { key: 'cards', label: 'การ์ดและฤดูกาล', to: '/admin/cards', icon: 'cards' },
      { key: 'shops', label: 'ร้านค้า', to: '/admin/shops', icon: 'store' },
      { key: 'settings', label: 'ตั้งค่าระบบ', to: '/admin/settings', icon: 'gear', adminOnly: true },
    ],
  },
];

export function useStaffBody() {
  useEffect(() => {
    document.body.classList.add('staff');
    return () => document.body.classList.remove('staff');
  }, []);
}

export function useSessionExpired(error: unknown) {
  const qc = useQueryClient();
  useEffect(() => {
    if (isApiError(error) && (error.code === 'NO_SESSION' || error.status === 401))
      qc.setQueryData(['staff', 'me'], null);
  }, [error, qc]);
}

const item: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  lineHeight: 1.6,
  padding: '9px 12px',
  borderRadius: RADIUS.md,
  color: C.menuText,
  fontWeight: W.strong,
  fontSize: T.md,
  textDecoration: 'none',
  transition: 'background-color 150ms, color 150ms',
};
const itemOn: CSSProperties = { ...item, background: C.menuOnBg, color: C.menuOnText };

const sideBtn: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  width: '100%',
  height: 44,
  padding: '0 12px',
  borderRadius: RADIUS.md,
  border: 'none',
  background: 'transparent',
  color: C.menuText,
  fontWeight: W.strong,
  fontSize: T.md,
  lineHeight: 1.6,
  textAlign: 'left',
  transition: 'background-color 150ms, color 150ms',
};

const LEADING_VOWELS = new Set(['เ', 'แ', 'โ', 'ใ', 'ไ']);

export function initials(name: string): string {
  const firstLetter = (w: string) => Array.from(w).find((ch) => !LEADING_VOWELS.has(ch)) ?? '';
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '';
  if (words.length > 1) return firstLetter(words[0]) + firstLetter(words[1]);
  return Array.from(words[0])
    .filter((ch) => !LEADING_VOWELS.has(ch))
    .slice(0, 2)
    .join('');
}

function Badge({ n, label }: { n: number; label: string }) {
  return (
    <span
      aria-label={label}
      style={{
        marginLeft: 'auto',
        minWidth: 24,
        padding: '0 8px',
        borderRadius: RADIUS.pill,
        background: C.danger,
        color: C.white,
        fontSize: T.sm,
        lineHeight: 1.6,
        textAlign: 'center',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {n}
    </span>
  );
}

function Menu({
  me,
  active,
  reviewCount,
  onTour,
}: {
  me: StaffMe;
  active: AdminSection;
  reviewCount?: number;
  onTour: () => void;
}) {
  const nav = useNavigate();
  const logout = useStaffLogout();
  return (
    <nav aria-label="เมนูหลังบ้าน" className="admin-menu" style={{ background: C.menuBg, color: C.menuText }}>
      <div style={{ padding: '24px 20px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>
        <span
          aria-hidden="true"
          style={{
            width: 40,
            height: 40,
            borderRadius: RADIUS.md,
            background: C.green,
            color: C.white,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flex: 'none',
          }}
        >
          <Icon name="leaf" size={22} />
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: W.black, fontSize: T.md, lineHeight: 1.6, color: C.ink, whiteSpace: 'nowrap' }}>
            Botanic Card Quest
          </div>
          <div style={{ fontSize: T.sm, lineHeight: 1.6, color: C.muted, whiteSpace: 'nowrap' }}>หลังบ้านพนักงาน</div>
        </div>
      </div>
      <div
        style={{
          flex: '1 1 auto',
          overflowY: 'auto',
          padding: '8px 16px 16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        {MENU.map((g) => {
          const items = g.items.filter((m) => !m.adminOnly || me.role === 'admin');
          if (!items.length) return null;
          return (
            <div key={g.heading} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ padding: '0 12px 4px', fontSize: T.sm, lineHeight: 1.6, color: C.muted }}>{g.heading}</div>
              {items.map((m) => {
                const on = m.key === active;
                return (
                  <Link
                    key={m.key}
                    to={m.to}
                    data-tour={`menu-${m.key}`}
                    className={on ? undefined : 'admin-menu-item'}
                    aria-current={on ? 'page' : undefined}
                    style={on ? itemOn : item}
                  >
                    <Icon name={m.icon} />
                    <span>{m.label}</span>
                    {m.key === 'review' && reviewCount ? (
                      <Badge n={reviewCount} label={`ค้าง ${reviewCount} รายการ`} />
                    ) : null}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>
      <div
        style={{
          padding: '12px 16px 20px',
          borderTop: `1px solid ${C.menuLine}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}
      >
        <button type="button" data-tour="admin-tour" className="admin-side-btn" onClick={onTour} style={sideBtn}>
          <Icon name="help" />
          แนะนำการใช้งาน
        </button>
        <div
          data-tour="admin-account"
          style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', minWidth: 0 }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 40,
              height: 40,
              borderRadius: RADIUS.pill,
              background: C.okBgActive,
              color: C.okFg,
              fontWeight: W.black,
              fontSize: T.sm,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flex: 'none',
            }}
          >
            {initials(me.display_name)}
          </span>
          <div style={{ lineHeight: 1.6, minWidth: 0 }}>
            <div style={{ color: C.ink, fontSize: T.md, overflowWrap: 'anywhere' }}>{me.display_name}</div>
            <div style={{ fontSize: T.sm, color: C.muted }}>{ROLE_TH[me.role] ?? me.role}</div>
          </div>
        </div>
        <button
          type="button"
          className="admin-side-btn"
          disabled={logout.isPending}
          onClick={() => logout.mutate(undefined, { onSuccess: () => nav('/admin/login', { replace: true }) })}
          style={{
            ...sideBtn,
            cursor: logout.isPending ? 'not-allowed' : 'pointer',
            opacity: logout.isPending ? 0.5 : 1,
          }}
        >
          <Icon name="logout" />
          ออกจากระบบ
        </button>
        <div
          role={logout.error ? 'alert' : undefined}
          style={{ color: C.menuError, fontSize: T.sm, lineHeight: 1.6, padding: logout.error ? '0 12px' : 0 }}
        >
          {logout.error ? errorText(logout.error) : null}
        </div>
      </div>
    </nav>
  );
}

function TopBar({ reviewCount }: { reviewCount?: number }) {
  const nav = useNavigate();
  const [text, setText] = useState('');
  const n = reviewCount ?? 0;
  return (
    <div className="admin-top">
      <form
        role="search"
        className="admin-search"
        onSubmit={(e) => {
          e.preventDefault();
          const digits = text.replace(/\D/g, '');
          if (digits) nav(`/admin/pins?phone=${digits}`);
        }}
      >
        <span style={{ color: C.muted, display: 'flex' }}>
          <Icon name="search" />
        </span>
        <input
          type="search"
          inputMode="numeric"
          aria-label="ค้นหาผู้เล่นด้วยเบอร์โทร"
          placeholder="ค้นหาผู้เล่นด้วยเบอร์โทร"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </form>
      <Link
        to="/admin/review"
        className="admin-bell"
        aria-label={n ? `เรื่องที่ต้องตรวจ ${n} รายการ` : 'เรื่องที่ต้องตรวจ ไม่มีค้าง'}
      >
        <Icon name="bell" />
        <span aria-hidden="true" className="admin-bell-n" style={{ visibility: n ? 'visible' : 'hidden' }}>
          {n > 99 ? '99+' : n}
        </span>
      </Link>
    </div>
  );
}

function Blank({ children }: { children?: ReactNode }) {
  return (
    <div
      aria-busy={!children}
      style={{
        minHeight: '100dvh',
        background: C.bg,
        fontFamily: SANS,
        fontWeight: W.strong,
        color: C.label,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        boxSizing: 'border-box',
      }}
    >
      {children}
    </div>
  );
}

export function RequireStaff({ role, children }: { role?: 'admin'; children: (me: StaffMe) => ReactNode }) {
  useStaffBody();
  const me = useStaffMe();
  const loc = useLocation();
  if (me.isPending) return <Blank />;
  if (me.isError)
    return (
      <Blank>
        <div
          role="alert"
          style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}
        >
          <div style={{ fontSize: T.md }}>{errorText(me.error)}</div>
          <Button variant="primary" busy={me.isFetching} onClick={() => me.refetch()}>
            ลองโหลดอีกครั้ง
          </Button>
        </div>
      </Blank>
    );
  if (!me.data) return <Navigate to={`/admin/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (role === 'admin' && me.data.role !== 'admin')
    return (
      <Blank>
        <div role="alert" style={{ textAlign: 'center', fontSize: T.md }}>
          หน้านี้สำหรับผู้ดูแลระบบเท่านั้น <Link to="/admin">กลับหน้าภาพรวม</Link>
        </div>
      </Blank>
    );
  return <>{children(me.data)}</>;
}

export function AdminShell({
  active,
  role,
  reviewCount,
  title,
  children,
}: {
  active: AdminSection;
  role?: 'admin';
  reviewCount?: number;
  title: string;
  children: ReactNode;
}) {
  const [tour, setTour] = useState(false);
  useEffect(() => {
    const prev = document.title;
    document.title = `${title} Botanic Card Quest`;
    return () => {
      document.title = prev;
    };
  }, [title]);
  return (
    <RequireStaff role={role}>
      {(me) => (
        <div
          className="admin-root"
          style={{ background: C.bg, fontFamily: SANS, fontWeight: W.strong, color: C.label }}
        >
          <Menu me={me} active={active} reviewCount={reviewCount} onTour={() => setTour(true)} />
          <main className="admin-main">
            <TopBar reviewCount={reviewCount} />
            {children}
          </main>
          <AdminTour staffId={me.id} open={tour} onOpenChange={setTour} />
        </div>
      )}
    </RequireStaff>
  );
}

export function ErrorLine({ error, style }: { error: unknown; style?: CSSProperties }) {
  if (!error) return null;
  return (
    <div role="alert" style={{ color: C.danger, fontSize: T.sm, fontWeight: W.strong, lineHeight: 1.6, ...style }}>
      {typeof error === 'string' ? error : errorText(error)}
    </div>
  );
}
