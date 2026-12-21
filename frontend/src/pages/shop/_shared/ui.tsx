// Shared values and pieces of the shop app (docs/08 "ร้านค้า", design: handoff/design/screens/Shop*.dc.html).
// The shop app is Thai only: strings live in the pages, copied from the design's markup.
import '@fontsource/sarabun/400.css';
import '@fontsource/sarabun/500.css';
import '@fontsource/sarabun/600.css';
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router';
import { isApiError } from '@/api/client';

export const C = {
  ink: '#1B3B2B',
  label: '#33473B',
  muted: '#55685C',
  line: '#E2DACB',
  rowLine: '#F0EBE0',
  field: '#D9D0BE',
  cream: '#F7F2E6',
  camCaption: '#CFE0D2',
  frame: '#C9A227',
  green: '#2F7D4A',
  okBg: '#E4EFE3',
  danger: '#A63E2A',
  issue: '#C8553D',
  offBg: '#F6DDD6',
} as const;

/** Body text (Sarabun) and headings/numbers (Prompt), as in the design's inline styles. */
export const SANS = "Sarabun, 'Noto Sans SC', sans-serif";
export const HEAD = "Prompt, 'Noto Sans SC', sans-serif";
export const TZ = 'Asia/Bangkok';

/** The phone frame of every shop page: 390 × 844 in the design, max 480 wide here. */
export const pageStyle: CSSProperties = {
  width: '100%',
  maxWidth: 480,
  margin: '0 auto',
  minHeight: '100dvh',
  boxSizing: 'border-box',
  background: '#FFFFFF',
  fontFamily: SANS,
  color: C.ink,
  display: 'flex',
  flexDirection: 'column',
  padding: '18px 18px 22px',
  gap: 14,
};

/** Big green action of the page bottoms (design <a>: 52 px, radius 14). */
export const btnGreen: CSSProperties = {
  boxSizing: 'content-box',
  padding: 0,
  border: 0,
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  height: 52,
  borderRadius: 14,
  background: C.green,
  color: '#FFFFFF',
  fontFamily: HEAD,
  fontWeight: 600,
  fontSize: 16,
};

/** Shop pages use the staff font on <body> (base.css body.staff) and set the tab title. */
export function useShopPage(title: string) {
  useEffect(() => {
    document.body.classList.add('staff');
    const prev = document.title;
    document.title = `${title} | ร้านค้า Botanic Card Quest`;
    return () => {
      document.body.classList.remove('staff');
      document.title = prev;
    };
  }, [title]);
}

/** Transparent layer that grows a small control's touch area to ≥ 48 px without changing its drawn size. */
export const HitArea = ({ y = 0, x = 0 }: { y?: number; x?: number }) => (
  <span aria-hidden="true" style={{ position: 'absolute', top: -y, bottom: -y, left: -x, right: -x }} />
);

/** Header of the inner pages: back square (44 px drawn, 48 px touch area) + title. */
export function BackHeader({
  to,
  title,
  icon = 22,
  children,
}: {
  to: string;
  title: string;
  icon?: 20 | 22;
  children?: ReactNode;
}) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <Link
        to={to}
        aria-label="ย้อนกลับ"
        style={{
          // 44 px square as drawn; the 2 px padding (background clipped) makes the touch target 48 px
          width: 44,
          height: 44,
          padding: 2,
          margin: -2,
          borderRadius: 14,
          backgroundColor: C.cream,
          backgroundClip: 'content-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: C.ink,
          flexShrink: 0,
        }}
      >
        <svg
          width={icon}
          height={icon}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={icon === 20 ? 2 : 2.4}
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </Link>
      <h1 style={{ margin: 0, flex: 1, fontFamily: HEAD, fontWeight: 600, fontSize: 20 }}>{title}</h1>
      {children}
    </div>
  );
}

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** 'YYYY-MM-DD' (a Bangkok calendar date from the server) → '4 ธ.ค.' */
export function thaiDay(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? '');
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : (ymd ?? '');
}

/** ISO UTC → 'HH:MM' in Bangkok. */
export function bkkTime(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

/** Today's Bangkok date 'YYYY-MM-DD'. */
export function bkkToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    now,
  );
}

/** 1500 → '1,500'; GP, counts and stock. */
export const num = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export const money = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Thai message for an API error of the shop app. */
export function errorText(e: unknown): string {
  if (!e) return '';
  if (isApiError(e)) {
    if (e.code === 'OFFLINE') return 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
    if (e.code === 'LOGIN_FAILED') return 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
    if (e.status === 429) return 'ทำรายการถี่เกินไป กรุณารอสักครู่แล้วลองใหม่';
    if (e.code === 'NO_SESSION' || e.status === 401) return 'หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่';
    if (e.code === 'GP_NOT_ENOUGH') return 'GP ของลูกค้าไม่พอ ให้ลูกค้าสร้าง QR ใหม่';
    if (e.code === 'REWARD_OUT_OF_STOCK') return 'ของรางวัลนี้หมดแล้ว ติดต่อเจ้าหน้าที่สวน';
    if (e.code === 'REDEEM_BAHT_TOO_HIGH') return 'ส่วนลดเกินมูลค่าของ QR นี้';
    if (e.status === 400) return 'ข้อมูลไม่ถูกต้อง ตรวจสอบแล้วลองใหม่';
    if (e.status >= 500) return 'ระบบขัดข้อง ลองใหม่อีกครั้งในอีกสักครู่';
  }
  return 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง';
}
