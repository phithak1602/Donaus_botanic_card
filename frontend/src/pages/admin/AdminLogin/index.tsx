// AdminLogin (/admin/login) · design: handoff/design/screens/AdminLogin.dc.html (docs/02, docs/08).
// Staff account (staff_users, role admin/staff): username + password → POST /admin/auth/login → ?next= (an /admin
// path only) or /admin. The design's "รหัสยืนยัน 6 หลักจากแอป" field is not built: the server has no 2FA yet
// (DECISIONS.md), and a field that is not checked would look like protection that is not there.
import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/500.css';
import '@fontsource/sarabun/600.css';
import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { R } from '@/app/paths';
import { IMG } from '@/assets/manifest';
import { useFixtures } from '@/api/client';
import { useStaffLogin } from '@/api/walk';
import { useStaffBody } from '../_shared/AdminShell';
import { C, HEAD, SANS, errorText, field } from '../_shared/ui';
import { DemoSlot } from '@/demo';

const label: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontFamily: HEAD,
  fontWeight: 500,
  fontSize: 13.5,
  color: C.label,
};

/** Only back-office paths are accepted as ?next= (no open redirect). */
function safeNext(next: string | null): string {
  if (next && /^\/admin(\/|$|\?)/.test(next) && !next.startsWith('/admin/login')) return next;
  return '/admin';
}

export default function AdminLogin() {
  useStaffBody();
  const nav = useNavigate();
  const [params] = useSearchParams();
  // ?fixture=design shows the design's filled-in form
  const demo = useFixtures();
  const [username, setUsername] = useState(demo ? 'somying@example.org' : '');
  const [password, setPassword] = useState(demo ? 'demo-pass1' : '');
  const [error, setError] = useState('');
  const login = useStaffLogin();

  useEffect(() => {
    const prev = document.title;
    document.title = 'เข้าสู่ระบบพนักงาน Botanic Card Quest';
    return () => {
      document.title = prev;
    };
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (login.isPending) return;
    if (!username.trim() || !password) {
      setError('กรอกชื่อผู้ใช้และรหัสผ่าน');
      return;
    }
    setError('');
    signIn(username.trim(), password);
  }

  function signIn(username: string, password: string) {
    login.mutate(
      { username, password },
      {
        onSuccess: () => nav(safeNext(params.get('next')), { replace: true }),
        onError: (err) => {
          setError(errorText(err));
          setPassword('');
        },
      },
    );
  }

  return (
    <div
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
      <form
        onSubmit={submit}
        noValidate
        aria-label="เข้าสู่ระบบพนักงาน"
        style={{
          width: '100%',
          maxWidth: 420,
          background: '#FFFFFF',
          borderRadius: 16,
          boxSizing: 'border-box',
          padding: 32,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
          boxShadow: '0 10px 30px rgba(27, 59, 43, 0.08)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img src={IMG.mascot_pruk} alt="" style={{ height: 64 }} />
          <div>
            <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 700, fontSize: 20 }}>Botanic Card Quest</h1>
            <div style={{ fontSize: 14, color: C.muted }}>หลังบ้านพนักงานสวน</div>
          </div>
        </div>
        <label style={label}>
          อีเมลหรือชื่อผู้ใช้
          <input
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus={!demo}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            style={field}
          />
        </label>
        <label style={label}>
          รหัสผ่าน
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={field}
          />
        </label>
        {error ? (
          <div role="alert" style={{ color: C.danger, fontSize: 14, fontWeight: 600 }}>
            {error}
          </div>
        ) : null}
        <button
          type="submit"
          disabled={login.isPending}
          aria-busy={login.isPending}
          style={{
            boxSizing: 'content-box',
            padding: 0,
            border: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: 48,
            borderRadius: 12,
            background: C.ink,
            color: C.cream,
            fontFamily: HEAD,
            fontWeight: 600,
            fontSize: 16,
            opacity: login.isPending ? 0.7 : 1,
          }}
        >
          เข้าสู่ระบบ
        </button>
        <p style={{ margin: 0, fontSize: 13.5, color: C.muted, lineHeight: 1.6 }}>
          ลืมรหัสผ่าน ติดต่อผู้ดูแลระบบ
        </p>
        <p style={{ margin: 0, fontSize: 14, color: C.muted, lineHeight: 1.6 }}>
          พนักงานร้านค้า{' '}
          <Link to={R.ShopLogin} style={{ color: C.ink, fontWeight: 600 }}>
            เข้าสู่ระบบร้านค้า
          </Link>
        </p>
        <DemoSlot page="adminLogin" api={{ login: signIn }} />
      </form>
    </div>
  );
}
