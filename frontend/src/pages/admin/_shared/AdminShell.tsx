import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/700.css';
import '@fontsource/sarabun/800.css';
import './admin.css';
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { zonedDate, type StaffMe } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useReviewCounts } from '@/api/adminReview';
import { useStaffLogout, useStaffMe } from '@/api/walk';
import type { TourStep } from '@/components/GuideTour';
import { C, NUM, RADIUS, ROLE_TH, SANS, T, W, clockText, errorText, thaiDate } from './ui';
import { Button } from './kit/Button';
import { Icon, type IconName } from './icons';
import AdminTour, { useTourReady } from './AdminTour';

export type AdminSection =
  'dashboard' | 'stats' | 'players' | 'review' | 'feedback' | 'stations' | 'cards' | 'shops' | 'finance' | 'settings';

interface MenuItem {
  key: AdminSection;
  label: string;
  to: string;
  icon: IconName;
}

const MENU: { heading: string; items: MenuItem[] }[] = [
  {
    heading: 'งานประจำวัน',
    items: [
      { key: 'dashboard', label: 'ภาพรวม', to: '/admin', icon: 'home' },
      { key: 'stats', label: 'สถิติ', to: '/admin/stats', icon: 'chart' },
      { key: 'players', label: 'ผู้เล่น', to: '/admin/pins', icon: 'users' },
      { key: 'review', label: 'เรื่องที่ต้องตรวจ', to: '/admin/review', icon: 'alert' },
      { key: 'feedback', label: 'ความเห็นผู้เล่น', to: '/admin/feedback', icon: 'chat' },
    ],
  },
  {
    heading: 'ตั้งค่าเกม',
    items: [
      { key: 'stations', label: 'สถานีและเกม', to: '/admin/stations', icon: 'map' },
      { key: 'cards', label: 'การ์ดและฤดูกาล', to: '/admin/cards', icon: 'cards' },
      { key: 'shops', label: 'ร้านค้าและของรางวัล', to: '/admin/shops', icon: 'store' },
      { key: 'settings', label: 'ตั้งค่าระบบ', to: '/admin/settings', icon: 'sliders' },
    ],
  },
];

export interface ShellHead {
  title?: string;
  updatedAt?: number;
  back?: { to: string; label: string };
}

const HeadContext = createContext<(head: ShellHead) => void>(() => undefined);

export function useShellHead({ title, updatedAt, back }: ShellHead) {
  const set = useContext(HeadContext);
  const to = back?.to;
  const label = back?.label;
  useEffect(() => {
    set({ title, updatedAt, back: to && label ? { to, label } : undefined });
    return () => set({});
  }, [set, title, updatedAt, to, label]);
}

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
  flex: 'none',
  height: 'var(--menu-item)',
  padding: '0 12px',
  boxSizing: 'border-box',
  lineHeight: 1.6,
  whiteSpace: 'nowrap',
  borderRadius: RADIUS.md,
  color: C.menuText,
  fontWeight: W.regular,
  fontSize: T.md,
  textDecoration: 'none',
  transition: 'background-color 150ms, color 150ms',
};
const itemOn: CSSProperties = { ...item, background: C.menuOnBg, color: C.menuOnText };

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
        minWidth: 28,
        boxSizing: 'border-box',
        padding: '0 8px',
        borderRadius: RADIUS.pill,
        background: C.danger,
        color: C.white,
        fontSize: T.sm,
        fontWeight: W.strong,
        lineHeight: 1.6,
        textAlign: 'center',
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      {n}
    </span>
  );
}

function Menu({ me, active }: { me: StaffMe; active: AdminSection }) {
  const nav = useNavigate();
  const logout = useStaffLogout();
  const counts = useReviewCounts(true).data;
  const waiting = counts ? counts.plays + counts.names : 0;
  return (
    <nav aria-label="เมนูหลังบ้าน" className="admin-menu" style={{ background: C.menuBg, color: C.menuText }}>
      <div style={{ padding: 'var(--menu-top) 24px var(--menu-gap)', display: 'flex', alignItems: 'center', gap: 12 }}>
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
          <div style={{ fontWeight: W.strong, fontSize: T.md, lineHeight: 1.6, color: C.ink, whiteSpace: 'nowrap' }}>
            Botanic Card Quest
          </div>
          <div style={{ fontSize: T.sm, lineHeight: 1.6, color: C.muted, whiteSpace: 'nowrap' }}>สำหรับพนักงาน</div>
        </div>
      </div>
      <div className="admin-menu-list">
        {MENU.map((g, i) => (
          <div key={g.heading} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div
              style={{
                padding: i ? 'var(--menu-gap) 12px 4px' : '11px 12px 4px',
                fontSize: T.tab,
                fontWeight: W.black,
                lineHeight: 1.6,
                color: C.ink,
              }}
            >
              {g.heading}
            </div>
            {g.items.map((m) => {
              const on = m.key === active;
              return (
                <Link
                  key={m.key}
                  to={m.to}
                  className={on ? undefined : 'admin-menu-item'}
                  aria-current={on ? 'page' : undefined}
                  style={on ? itemOn : item}
                >
                  <Icon name={m.icon} />
                  <span>{m.label}</span>
                  {m.key === 'review' && waiting > 0 ? <Badge n={waiting} label={`ค้าง ${waiting} รายการ`} /> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
      <div className="admin-account">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
          <span
            aria-hidden="true"
            style={{
              width: 44,
              height: 44,
              boxSizing: 'border-box',
              borderRadius: RADIUS.pill,
              border: `2px solid ${C.focus}`,
              background: C.white,
              color: C.softFg,
              boxShadow: '0 2px 6px rgba(15, 23, 42, 0.12)',
              fontWeight: W.strong,
              fontSize: T.sm,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flex: 'none',
            }}
          >
            {initials(me.display_name)}
          </span>
          <div style={{ flex: 1, lineHeight: 1.6, minWidth: 0 }}>
            <div style={{ color: C.ink, fontSize: T.md, fontWeight: W.strong, overflowWrap: 'anywhere' }}>
              {me.display_name}
            </div>
            <div style={{ fontSize: T.sm, color: C.green }}>{ROLE_TH[me.role] ?? me.role}</div>
          </div>
          <button
            type="button"
            className="admin-signout"
            aria-label="ออกจากระบบ"
            title="ออกจากระบบ"
            disabled={logout.isPending}
            aria-busy={logout.isPending || undefined}
            onClick={() => logout.mutate(undefined, { onSuccess: () => nav('/admin/login', { replace: true }) })}
            style={{
              flex: 'none',
              width: 44,
              height: 44,
              padding: 0,
              border: 0,
              borderRadius: RADIUS.pill,
              background: C.danger,
              color: C.white,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: logout.isPending ? 'not-allowed' : 'pointer',
              opacity: logout.isPending ? 0.5 : 1,
              transition: 'background-color 150ms, opacity 150ms',
            }}
          >
            <Icon name="logout" />
          </button>
        </div>
        <div role={logout.error ? 'alert' : undefined} style={{ color: C.menuError, fontSize: T.sm, lineHeight: 1.6 }}>
          {logout.error ? errorText(logout.error) : null}
        </div>
      </div>
    </nav>
  );
}

const round: CSSProperties = {
  flex: 'none',
  width: 44,
  height: 44,
  padding: 0,
  border: 0,
  borderRadius: RADIUS.pill,
  background: C.white,
  color: C.label,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  transition: 'background-color 150ms, color 150ms',
};

function Header({ title, updatedAt, back, help, onHelp }: ShellHead & { help: boolean; onHelp: () => void }) {
  return (
    <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: '16px 24px' }}>
      <div style={{ flex: '1 1 260px', minWidth: 0, display: 'flex', alignItems: 'flex-start', gap: 16 }}>
        {back ? (
          <Link
            to={back.to}
            aria-label={back.label}
            title={back.label}
            className="admin-round"
            style={{ ...round, marginTop: 4 }}
          >
            <Icon name="chevronLeft" size={22} />
          </Link>
        ) : null}
        <h1 className="admin-title" style={{ minWidth: 0, fontWeight: W.black, color: C.ink }}>
          {title}
        </h1>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginLeft: 'auto', paddingTop: 4 }}>
        <span style={{ ...NUM, fontSize: T.md, lineHeight: 1.6, color: C.mutedOnGrey }}>
          {thaiDate(zonedDate(new Date()))}
          {updatedAt ? ` อัปเดต ${clockText(updatedAt)} น.` : ''}
        </span>
        <button
          type="button"
          data-tour="help"
          className="admin-round"
          aria-label="พาดูวิธีใช้หน้านี้"
          title="พาดูวิธีใช้หน้านี้"
          onClick={onHelp}
          style={{ ...round, visibility: help ? 'visible' : 'hidden' }}
        >
          <Icon name="help" size={22} />
        </button>
      </div>
    </header>
  );
}

function Blank({ children }: { children?: ReactNode }) {
  return (
    <div
      className="admin-login"
      aria-busy={!children}
      style={{
        minHeight: 'calc(100dvh / var(--page-scale, 1))',
        background: C.bg,
        fontFamily: SANS,
        fontWeight: W.regular,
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
  if (me.isError && !me.data)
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

export interface AdminShellProps {
  active: AdminSection;
  title: string;
  updatedAt?: number;
  back?: { to: string; label: string };
  tour?: TourStep[];
  autoTour?: boolean;
  role?: 'admin';
  children: ReactNode;
}

export function AdminShell({
  active,
  title,
  updatedAt,
  back,
  tour,
  autoTour = false,
  role,
  children,
}: AdminShellProps) {
  const [head, setHead] = useState<ShellHead>({});
  const shown = head.title ?? title;
  useEffect(() => {
    const prev = document.title;
    document.title = `${shown} Botanic Card Quest`;
    return () => {
      document.title = prev;
    };
  }, [shown]);
  return (
    <RequireStaff role={role}>
      {(me) => (
        <Frame
          me={me}
          active={active}
          head={{ title: shown, updatedAt: head.updatedAt ?? updatedAt, back: head.back ?? back }}
          tour={tour}
          autoTour={autoTour}
        >
          <HeadContext.Provider value={setHead}>{children}</HeadContext.Provider>
        </Frame>
      )}
    </RequireStaff>
  );
}

interface FrameProps {
  me: StaffMe;
  active: AdminSection;
  head: ShellHead;
  tour?: TourStep[];
  autoTour: boolean;
  children: ReactNode;
}

function Frame({ me, active, head, tour, autoTour, children }: FrameProps) {
  const [touring, setTouring] = useState(false);
  const main = useRef<HTMLElement>(null);
  const ready = useTourReady(main, tour);
  return (
    <div className="admin-root" style={{ background: C.bg, fontFamily: SANS, fontWeight: W.regular, color: C.label }}>
      <Menu me={me} active={active} />
      <main ref={main} className="admin-main">
        <Header {...head} help={ready.any} onHelp={() => setTouring(true)} />
        {children}
      </main>
      <AdminTour
        staffId={me.id}
        steps={tour}
        auto={autoTour && ready.any && ready.loaded}
        open={touring}
        onOpenChange={setTouring}
      />
    </div>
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
