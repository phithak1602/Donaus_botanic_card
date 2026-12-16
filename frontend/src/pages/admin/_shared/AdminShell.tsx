// Back-office frame shared by every /admin page (design: the <nav> + <main> of handoff/design/screens/Admin*.dc.html,
// identical in all of them except the current item) and the staff guard: no session → /admin/login?next=<here>.
// Roles (docs/08): admin = everything, staff = no finance and no settings (those menu items are hidden).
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
import AdminTour from './AdminTour';

export type AdminSection = 'dashboard' | 'cards' | 'stations' | 'shops' | 'players' | 'finance' | 'review' | 'settings';

const MENU: { key: AdminSection; label: string; to: string; adminOnly?: boolean }[] = [
  { key: 'dashboard', label: 'ภาพรวม', to: '/admin' },
  { key: 'cards', label: 'การ์ดและฤดูกาล', to: '/admin/cards' },
  { key: 'stations', label: 'สถานีและ QR', to: '/admin/stations' },
  { key: 'shops', label: 'ร้านค้า', to: '/admin/shops' },
  { key: 'players', label: 'PIN ผู้เล่น', to: '/admin/players' },
  { key: 'finance', label: 'การเงินและผู้เล่น', to: '/admin/finance', adminOnly: true },
  { key: 'review', label: 'ตรวจสอบ', to: '/admin/review' },
  { key: 'settings', label: 'ตั้งค่าเกม', to: '/admin/settings', adminOnly: true },
];

/** The staff pages use the staff background/font on <body> (base.css body.staff). */
export function useStaffBody() {
  useEffect(() => {
    document.body.classList.add('staff');
    return () => document.body.classList.remove('staff');
  }, []);
}

/** A query of an admin page failed with NO_SESSION (cookie expired, account disabled) → back to the login. */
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
  justifyContent: 'space-between',
  gap: 8,
  lineHeight: 1.6,
  padding: '10px 14px',
  borderRadius: RADIUS.md,
  border: '1px solid transparent',
  color: C.menuText,
  fontWeight: W.strong,
  fontSize: T.md,
  textDecoration: 'none',
  transition: 'background-color 150ms, color 150ms',
};
const itemOn: CSSProperties = { ...item, background: C.menuOnBg, color: C.menuOnText, borderColor: C.menuOnLine };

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
      <div style={{ padding: '24px 24px 20px', borderBottom: `1px solid ${C.menuLine}` }}>
        <div style={{ fontWeight: W.black, fontSize: T.lg, lineHeight: 1.6, color: C.white }}>Botanic Card Quest</div>
        <div style={{ fontSize: T.sm, lineHeight: 1.6 }}>หลังบ้านพนักงาน</div>
      </div>
      <div
        style={{
          flex: '1 1 auto',
          overflowY: 'auto',
          padding: '16px',
          display: 'flex',
          flexDirection: 'column',
          gap: 4,
        }}
      >
        {MENU.filter((m) => !m.adminOnly || me.role === 'admin').map((m) => (
          <Link
            key={m.key}
            to={m.to}
            data-tour={`menu-${m.key}`}
            className={m.key === active ? undefined : 'admin-menu-item'}
            aria-current={m.key === active ? 'page' : undefined}
            style={m.key === active ? itemOn : item}
          >
            <span>{m.label}</span>
            {m.key === 'review' && reviewCount ? (
              <span
                aria-label={`ค้าง ${reviewCount} รายการ`}
                style={{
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
                {reviewCount}
              </span>
            ) : null}
          </Link>
        ))}
      </div>
      <div
        style={{
          padding: '16px 24px 24px',
          borderTop: `1px solid ${C.menuLine}`,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <button
          type="button"
          data-tour="admin-tour"
          className="admin-logout"
          onClick={onTour}
          style={{
            height: 44,
            borderRadius: RADIUS.sm,
            border: `1px solid ${C.menuBtnLine}`,
            background: 'transparent',
            color: C.menuBtnText,
            fontWeight: W.strong,
            fontSize: T.md,
            lineHeight: 1.6,
            cursor: 'pointer',
            transition: 'background-color 150ms',
          }}
        >
          แนะนำการใช้งาน
        </button>
        <div data-tour="admin-account" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ lineHeight: 1.6, minWidth: 0 }}>
            <div style={{ color: C.white, fontSize: T.md, overflowWrap: 'anywhere' }}>{me.display_name}</div>
            <div style={{ fontSize: T.sm }}>{ROLE_TH[me.role] ?? me.role}</div>
          </div>
          <button
            type="button"
            className="admin-logout"
            disabled={logout.isPending}
            onClick={() => logout.mutate(undefined, { onSuccess: () => nav('/admin/login', { replace: true }) })}
            style={{
              height: 44,
              borderRadius: RADIUS.sm,
              border: `1px solid ${C.menuBtnLine}`,
              background: 'transparent',
              color: C.menuBtnText,
              fontWeight: W.strong,
              fontSize: T.md,
              lineHeight: 1.6,
              cursor: logout.isPending ? 'not-allowed' : 'pointer',
              opacity: logout.isPending ? 0.5 : 1,
              transition: 'background-color 150ms',
            }}
          >
            ออกจากระบบ
          </button>
        </div>
        <div
          role={logout.error ? 'alert' : undefined}
          style={{ minHeight: logout.error ? undefined : 0, color: C.menuError, fontSize: T.sm, lineHeight: 1.6 }}
        >
          {logout.error ? errorText(logout.error) : null}
        </div>
      </div>
    </nav>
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

/** Renders children only for a signed-in staff account (role 'admin' when asked), else login / no-access notice. */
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

/**
 * Guard + frame of a back-office page. `reviewCount` = pending review items (badge of "ตรวจสอบ"), from the
 * dashboard/review API when that page wires it. `role="admin"` for finance and settings.
 */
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
          <main className="admin-main">{children}</main>
          <AdminTour staffId={me.id} open={tour} onOpenChange={setTour} />
        </div>
      )}
    </RequireStaff>
  );
}

/** Error line shown under a form/table (role alert so screen readers announce it). */
export function ErrorLine({ error, style }: { error: unknown; style?: CSSProperties }) {
  if (!error) return null;
  return (
    <div role="alert" style={{ color: C.danger, fontSize: T.sm, fontWeight: W.strong, lineHeight: 1.6, ...style }}>
      {typeof error === 'string' ? error : errorText(error)}
    </div>
  );
}
