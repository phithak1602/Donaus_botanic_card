// AdminLogin (/admin/login) design: handoff/design/screens/AdminLogin.dc.html (docs/02, docs/08).
// Staff account (staff_users, role admin/staff): username + password → POST /admin/auth/login → ?next= (an /admin
// path only) or /admin. The design's "รหัสยืนยัน 6 หลักจากแอป" field is not built: the server has no 2FA yet
// (DECISIONS.md), and a field that is not checked would look like protection that is not there.
import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/700.css';
import '@fontsource/sarabun/800.css';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { R } from '@/app/paths';
import { IMG } from '@/assets/manifest';
import { useFixtures } from '@/api/client';
import { useStaffLogin } from '@/api/walk';
import { useStaffBody } from '../_shared/AdminShell';
import { C, SANS, T, W, errorText } from '../_shared/ui';
import { Button, Field, cardStyle, inputStyle } from '../_shared/kit';
import { DemoSlot } from '@/demo';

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
      className="admin-login"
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
      <form
        onSubmit={submit}
        noValidate
        aria-label="เข้าสู่ระบบพนักงาน"
        style={{
          ...cardStyle,
          width: '100%',
          maxWidth: 420,
          padding: 32,
          display: 'flex',
          flexDirection: 'column',
          gap: 16,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <img src={IMG.mascot_pruk} alt="" height={64} style={{ height: 64 }} />
          <div>
            <h1 style={{ margin: 0, fontWeight: W.black, fontSize: T.lg, lineHeight: 1.6, color: C.ink }}>
              Botanic Card Quest
            </h1>
            <div style={{ fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>หลังบ้านพนักงานสวน</div>
          </div>
        </div>
        <Field label="อีเมลหรือชื่อผู้ใช้">
          <input
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus={!demo}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            style={inputStyle}
          />
        </Field>
        <Field label="รหัสผ่าน">
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            style={inputStyle}
          />
        </Field>
        <div
          role="alert"
          style={{
            minHeight: 22,
            margin: '-6px 0',
            color: C.danger,
            fontSize: T.sm,
            fontWeight: W.strong,
            lineHeight: 1.6,
          }}
        >
          {error}
        </div>
        <Button type="submit" variant="primary" busy={login.isPending} style={{ height: 48, fontSize: T.md }}>
          เข้าสู่ระบบ
        </Button>
        <p style={{ margin: 0, fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>ลืมรหัสผ่าน ติดต่อผู้ดูแลระบบ</p>
        <p style={{ margin: 0, fontSize: T.sm, color: C.muted, lineHeight: 1.6 }}>
          พนักงานร้านค้า{' '}
          <Link to={R.ShopLogin} style={{ color: C.green, fontWeight: W.strong }}>
            เข้าสู่ระบบร้านค้า
          </Link>
        </p>
        <DemoSlot page="adminLogin" api={{ login: signIn }} />
      </form>
    </div>
  );
}
