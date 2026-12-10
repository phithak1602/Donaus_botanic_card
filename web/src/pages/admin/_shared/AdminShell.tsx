// Back-office frame shared by every /admin page (design: the <nav> + <main> of handoff/design/screens/Admin*.dc.html,
// identical in all of them except the current item) and the staff guard: no session → /admin/login?next=<here>.
// Roles (docs/08): admin = everything, staff = no finance and no settings (those menu items are hidden).
import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/500.css';
import '@fontsource/sarabun/600.css';
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import type { StaffMe } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { useStaffLogout, useStaffMe } from '@/api/walk';
import { C, HEAD, ROLE_TH, SANS, errorText } from './ui';

export type AdminSection = 'dashboard' | 'cards' | 'stations' | 'shops' | 'finance' | 'review' | 'settings';

const MENU: { key: AdminSection; label: string; to: string; adminOnly?: boolean }[] = [
  { key: 'dashboard', label: 'ภาพรวม', to: '/admin' },
  { key: 'cards', label: 'การ์ดและฤดูกาล', to: '/admin/cards' },
  { key: 'stations', label: 'สถานีและ QR', to: '/admin/stations' },
  { key: 'shops', label: 'ร้านค้า', to: '/admin/shops' },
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

// line heights reproduce the design's box sizes (its screenshot used the system fallback fonts)
const item: CSSProperties = {
  lineHeight: '24px',
  padding: '10px 12px',
  borderRadius: 10,
  color: C.cream,
  fontFamily: HEAD,
  fontSize: 15,
};
const itemOn: CSSProperties = { ...item, background: 'rgba(247, 242, 230, 0.14)', color: '#FFFFFF', fontWeight: 600 };

function Menu({ me, active, reviewCount }: { me: StaffMe; active: AdminSection; reviewCount?: number }) {
  const nav = useNavigate();
  const logout = useStaffLogout();
  return (
    <nav
      aria-label="เมนูหลังบ้าน"
      className="admin-menu"
      style={{
        flex: '1 1 220px',
        maxWidth: 260,
        minWidth: 0,
        background: C.ink,
        color: C.cream,
        padding: '24px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 4,
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          fontFamily: HEAD,
          fontWeight: 700,
          fontSize: 18,
          lineHeight: '22px',
          whiteSpace: 'nowrap',
          padding: '0 10px 16px',
        }}
      >
        Botanic Card Quest
        <br />
        <span style={{ fontWeight: 500, fontSize: 13, color: C.menuSub }}>หลังบ้านพนักงาน</span>
      </div>
      {MENU.filter((m) => !m.adminOnly || me.role === 'admin').map((m) => (
        <Link
          key={m.key}
          to={m.to}
          aria-current={m.key === active ? 'page' : undefined}
          style={m.key === active ? itemOn : item}
        >
          {m.label}
          {m.key === 'review' && reviewCount ? (
            <>
              {' '}
              <span
                aria-label={`ค้าง ${reviewCount} รายการ`}
                style={{
                  display: 'inline-block',
                  minWidth: 20,
                  padding: '0 6px',
                  borderRadius: 999,
                  background: C.issue,
                  color: '#FFFFFF',
                  fontSize: 12,
                  textAlign: 'center',
                }}
              >
                {reviewCount}
              </span>
            </>
          ) : null}
        </Link>
      ))}
      <div
        style={{
          marginTop: 'auto',
          padding: '14px 10px 0',
          borderTop: '1px solid rgba(247, 242, 230, 0.2)',
          fontSize: 13.5,
          color: C.menuSub,
        }}
      >
        {me.display_name} · {ROLE_TH[me.role] ?? me.role}
        <br />
        <button
          type="button"
          disabled={logout.isPending}
          onClick={() => logout.mutate(undefined, { onSuccess: () => nav('/admin/login', { replace: true }) })}
          style={{
            boxSizing: 'content-box',
            padding: 0,
            border: 0,
            background: 'none',
            color: C.gold,
            fontFamily: HEAD,
            fontSize: 14,
          }}
        >
          ออกจากระบบ
        </button>
        {logout.error ? (
          <div role="alert" style={{ marginTop: 6, color: '#F6DDD6' }}>
            {errorText(logout.error)}
          </div>
        ) : null}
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
        color: C.ink,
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
          <div style={{ fontSize: 16 }}>{errorText(me.error)}</div>
          <button
            type="button"
            onClick={() => me.refetch()}
            style={{
              height: 42,
              padding: '0 16px',
              borderRadius: 10,
              border: 'none',
              background: C.ink,
              color: C.cream,
              fontFamily: HEAD,
              fontWeight: 600,
              fontSize: 14,
            }}
          >
            ลองใหม่
          </button>
        </div>
      </Blank>
    );
  if (!me.data) return <Navigate to={`/admin/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (role === 'admin' && me.data.role !== 'admin')
    return (
      <Blank>
        <div role="alert" style={{ textAlign: 'center', fontSize: 16 }}>
          หน้านี้สำหรับผู้ดูแลระบบเท่านั้น · <Link to="/admin">กลับหน้าภาพรวม</Link>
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
  useEffect(() => {
    const prev = document.title;
    document.title = `${title} · Botanic Card Quest`;
    return () => {
      document.title = prev;
    };
  }, [title]);
  return (
    <RequireStaff role={role}>
      {(me) => (
        <div
          style={{
            minHeight: '100dvh',
            background: C.bg,
            fontFamily: SANS,
            color: C.ink,
            display: 'flex',
            flexWrap: 'wrap',
          }}
        >
          <Menu me={me} active={active} reviewCount={reviewCount} />
          <main
            style={{
              flex: '999 1 560px',
              minWidth: 0,
              padding: '28px 32px',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              gap: 20,
            }}
          >
            {children}
          </main>
        </div>
      )}
    </RequireStaff>
  );
}

/** Error line shown under a form/table (role alert so screen readers announce it). */
export function ErrorLine({ error, style }: { error: unknown; style?: CSSProperties }) {
  if (!error) return null;
  return (
    <div role="alert" style={{ color: C.danger, fontSize: 14, fontWeight: 600, ...style }}>
      {typeof error === 'string' ? error : errorText(error)}
    </div>
  );
}
