// ShopLogin (/shop/login) · design: handoff/design/screens/ShopLogin.dc.html (docs/02 §8, docs/08).
// Shop staff account (shop_staff, made by the back office): รหัสร้าน + ชื่อผู้ใช้ + รหัสผ่าน → POST /shop/auth/login
// → ?next= (a /shop path only) or /shop/scan.
// รหัสร้าน: shops.code, set in AdminShops (shops made before it got 'SHOP-' + 2-digit id: SHOP-03 = shop 3; any case,
// "shop 3" works too). It goes to the server as shop_code and is checked after the password (401 SHOP_CODE_MISMATCH);
// the page also compares it with ShopMe.code and signs out again when they differ (a shared counter device logged
// into the wrong shop). The code is remembered on the device. See DECISIONS.md.
import { useState, type CSSProperties, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { IMG } from '@/assets/manifest';
import { shopCodeKey } from '@bcq/shared';
import { isApiError, useFixtures } from '@/api/client';
import { useShopLogin, useShopLogout } from '@/api/shop';
import { safeShopNext } from '../_shared/RequireShop';
import { C, HEAD, SANS, btnGreen, errorText, pageStyle, useShopPage } from '../_shared/ui';
import { DemoSlot } from '@/demo';

const label: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  fontFamily: HEAD,
  fontWeight: 500,
  fontSize: 13.5,
  // line heights reproduce the design's box sizes (its screenshot used other font metrics)
  lineHeight: '21.5px',
  color: C.label,
};

const field: CSSProperties = {
  height: 42,
  padding: '0 12px',
  borderRadius: 10,
  border: `1.5px solid ${C.field}`,
  background: '#FFFFFF',
  fontSize: 15,
  color: C.ink,
  boxSizing: 'border-box',
  width: '100%',
  fontFamily: SANS,
};

const CODE_KEY = 'bcq.shop.code';

/** A shop code as typed: letters, digits, dashes and spaces (e.g. SHOP-03). */
const CODE_RE = /^[A-Za-z0-9][A-Za-z0-9\s-]{1,30}$/;
const WRONG_SHOP = 'บัญชีนี้ไม่ใช่ของร้านตามรหัสร้านที่กรอก ตรวจสอบรหัสร้านแล้วลองใหม่';

export default function ShopLogin() {
  useShopPage('เข้าสู่ระบบร้านค้า');
  const nav = useNavigate();
  const [params] = useSearchParams();
  // ?fixture=design shows the design's filled-in form
  const demo = useFixtures();
  const [code, setCode] = useState(() => (demo ? 'SHOP-03' : (localStorage.getItem(CODE_KEY) ?? '')));
  const [username, setUsername] = useState(demo ? 'mali' : '');
  const [password, setPassword] = useState(demo ? 'demo1234' : '');
  const [error, setError] = useState('');
  const login = useShopLogin();
  const logout = useShopLogout();
  const busy = login.isPending || logout.isPending;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!code.trim() || !username.trim() || !password) {
      setError('กรอกรหัสร้าน ชื่อผู้ใช้ และรหัสผ่าน');
      return;
    }
    if (!CODE_RE.test(code.trim())) {
      setError('รหัสร้านไม่ถูกต้อง (เช่น SHOP-03)');
      return;
    }
    setError('');
    signIn(code.trim(), username.trim(), password);
  }

  function signIn(code: string, username: string, password: string) {
    login.mutate(
      { username, password, shop_code: code },
      {
        onSuccess: (me) => {
          if (shopCodeKey(me.code) !== shopCodeKey(code)) {
            setPassword('');
            setError(WRONG_SHOP);
            logout.mutate();
            return;
          }
          localStorage.setItem(CODE_KEY, code.toUpperCase());
          nav(safeShopNext(params.get('next')), { replace: true });
        },
        onError: (err) => {
          setError(isApiError(err) && err.code === 'SHOP_CODE_MISMATCH' ? WRONG_SHOP : errorText(err));
          setPassword('');
        },
      },
    );
  }

  return (
    <form onSubmit={submit} noValidate aria-label="เข้าสู่ระบบร้านค้า" style={{ ...pageStyle, justifyContent: 'center' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
        <img src={IMG.mascot_chompu} alt="" style={{ height: 96 }} />
        <h1 style={{ margin: 0, fontFamily: HEAD, fontWeight: 600, fontSize: 22, lineHeight: '37px' }}>
          เข้าสู่ระบบร้านค้า
        </h1>
        <span style={{ fontSize: 14, lineHeight: '20px', color: C.muted }}>สำหรับพนักงานร้านที่ร่วมรายการ</span>
      </div>
      <label style={label}>
        รหัสร้าน
        <input
          name="shop_code"
          autoComplete="organization"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="SHOP-03"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          style={field}
        />
      </label>
      <label style={label}>
        ชื่อผู้ใช้
        <input
          name="username"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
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
        <div role="alert" style={{ color: C.danger, fontSize: 15, fontWeight: 600, textAlign: 'center' }}>
          {error}
        </div>
      ) : null}
      <button type="submit" disabled={busy} style={{ ...btnGreen, marginTop: 6, opacity: busy ? 0.7 : 1 }}>
        {login.isPending ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}
      </button>
      <p style={{ margin: 0, textAlign: 'center', fontSize: 13.5, lineHeight: '24px', color: C.muted }}>
        ลืมรหัส ติดต่อเจ้าหน้าที่สวน
      </p>
      <DemoSlot page="shopLogin" api={{ login: signIn }} />
    </form>
  );
}
