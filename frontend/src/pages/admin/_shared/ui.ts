// Shared values of the back office (docs/08, design: handoff/design/screens/Admin*.dc.html).
// The back office is Thai only: strings live in the pages, copied from the design's markup.
import type { CSSProperties } from 'react';
import type { GameId } from '@bcq/shared';
import { isApiError } from '@/api/client';

export const C = {
  bg: '#F3EFE6',
  card: '#FFFFFF',
  ink: '#1B3B2B',
  label: '#33473B',
  muted: '#55685C',
  line: '#E2DACB',
  rowLine: '#F0EBE0',
  field: '#D9D0BE',
  cream: '#F7F2E6',
  menuSub: '#CFE0D2',
  gold: '#E8C95A',
  green: '#2F7D4A',
  danger: '#A63E2A',
  issue: '#C8553D',
  okBg: '#E4EFE3',
  okFg: '#1B5A33',
  offBg: '#F6DDD6',
  offFg: '#8E3A2E',
  offRow: '#FDF6F3',
  switchOff: '#C9C2B3',
  subtle: '#FAF8F3',
  dangerBg: '#FBE9E4',
  warnBg: '#F6EDCF',
  warnFg: '#6B4E0E',
  infoBg: '#E6EEF1',
  infoFg: '#24515E',
  focus: '#2F7D4A',
} as const;

export const T = { xs: 13, sm: 14, md: 16, lg: 20, xl: 26, num: 28 } as const;
export const W = { regular: 400, strong: 600 } as const;
export const RADIUS = { sm: 8, md: 10, lg: 16, pill: 999 } as const;
export const POP_SHADOW = '0 10px 30px rgba(27, 59, 43, 0.18)';
export const NUM: CSSProperties = { fontVariantNumeric: 'tabular-nums' };

/** Body text (Sarabun) and headings/numbers (Prompt), as in the design's inline styles. */
export const SANS = "Sarabun, 'Noto Sans SC', sans-serif";
export const HEAD = "Prompt, 'Noto Sans SC', sans-serif";

/** Text field of the design (login, selects): 42 px, 1.5 px border. */
export const field: CSSProperties = {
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

/** Dark primary button / outlined button of the page headers. */
export const btnPrimary: CSSProperties = {
  height: 42,
  padding: '0 16px',
  borderRadius: 10,
  border: 'none',
  background: C.ink,
  fontFamily: HEAD,
  fontWeight: 600,
  fontSize: 14,
  color: C.cream,
  display: 'inline-flex',
  alignItems: 'center',
};
export const btnOutline: CSSProperties = {
  height: 42,
  padding: '0 14px',
  borderRadius: 10,
  border: `1.5px solid ${C.ink}`,
  background: '#FFFFFF',
  fontFamily: HEAD,
  fontWeight: 600,
  fontSize: 14,
  color: C.ink,
};

/** Thai names of the games (admin only; the player side reads them from i18n). */
export const GAME_TH: Record<GameId, string> = {
  pitcher: 'ตีแมลงลงหม้อ',
  leafseeker: 'ส่องใบหาแมลง 3D',
  cottoncatch: 'เก็บปุยฝ้าย',
  folkswipe: 'ภูมิปัญญาพื้นบ้าน',
  pipes: 'ต่อท่อน้ำ',
  lotuspuzzle: 'เรียงภาพบัว',
  rootmaze: 'รากหาน้ำ',
  rainforest_ar: 'AR ป่าฝน',
  pollinator: 'ผึ้งผสมเกสร',
  butterfly_ar: 'AR จับผีเสื้อ',
  explorer_lens: 'แว่นขยาย (กลางแจ้ง)',
  fb_quiz: 'ควิซพฤกษ์',
  fb_spotdiff: 'จับผิดภาพพืช',
  fb_frog: 'กบกระโดดข้ามใบบัว',
  fb_camwater: 'เก็บน้ำให้ถังทอง',
  fb_rainforest: 'ค้นหาในป่าฝน',
  fb_orchidmatch: 'จับคู่กล้วยไม้',
  fb_lotusload: 'บัวรับน้ำหนัก',
  fb_planthome: 'พาพืชกลับบ้าน',
};

export const ROLE_TH = { admin: 'ผู้ดูแลระบบ', staff: 'พนักงาน' } as const;

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** 'YYYY-MM-DD' (a Bangkok calendar date from the server) → '4 ธ.ค. 2569'. */
export function thaiDate(ymd: string, withYear = true): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? '');
  if (!m) return ymd ?? '';
  const s = `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`;
  return withYear ? `${s} ${Number(m[1]) + 543}` : s;
}

/** 'YYYY-MM-DD' + n days (calendar arithmetic, no time zone involved). */
export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

/** Thai message for an API error of the back office. */
export function errorText(e: unknown): string {
  if (!e) return '';
  if (isApiError(e)) {
    if (e.code === 'OFFLINE') return 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบอินเทอร์เน็ตแล้วลองใหม่';
    if (e.code === 'LOGIN_FAILED') return 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
    if (e.status === 429) return 'ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่';
    if (e.code === 'NO_SESSION' || e.status === 401) return 'หมดเวลาเข้าสู่ระบบ กรุณาเข้าสู่ระบบใหม่';
    if (e.code === 'ADMIN_ONLY' || e.status === 403) return 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้';
    if (e.code === 'FALLBACK_NOT_ALLOWED') return 'เกมสำรองนี้ใช้กับสถานีนี้ไม่ได้';
    if (e.code === 'STATION_NOT_FOUND') return 'ไม่พบสถานีนี้';
    if (e.status === 400) return 'ข้อมูลไม่ถูกต้อง ตรวจสอบแล้วลองใหม่';
    if (e.status >= 500) return 'ระบบขัดข้อง ลองใหม่อีกครั้งในอีกสักครู่';
  }
  return 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง';
}

/** The outdoor magnifier ("แว่นขยาย", docs/08 "ตาราง 10 สถานี + แว่นขยาย") is listed like a station but has no QR. */
export const isLens = (s: { game: GameId }) => s.game === 'explorer_lens';
/** "3" or "◇" (first column of the station tables) */
export const stationNo = (s: { id: number; game: GameId }) => (isLens(s) ? '◇' : String(s.id));
/** "สถานี 3" or "แว่นขยาย" (messages) */
export const stationLabel = (s: { id: number; game: GameId }) => (isLens(s) ? 'แว่นขยาย' : `สถานี ${s.id}`);
