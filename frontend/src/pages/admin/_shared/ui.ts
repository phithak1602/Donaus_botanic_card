// Shared values of the back office (docs/08, design: handoff/design/screens/Admin*.dc.html).
// The back office is Thai only: strings live in the pages, copied from the design's markup.
import type { CSSProperties } from 'react';
import type { GameId, Mode } from '@bcq/shared';
import { isApiError } from '@/api/client';

export const C = {
  bg: '#F1F5F9',
  card: '#FFFFFF',
  white: '#FFFFFF',
  dangerLine: '#FECACA',
  qrCut: '#CBD5E1',
  ink: '#0F172A',
  label: '#334155',
  muted: '#64748B',
  mutedOnGrey: '#475569',
  line: '#E2E8F0',
  rowLine: '#E2E8F0',
  headLine: '#CBD5E1',
  fill: '#F1F5F9',
  field: '#CBD5E1',
  menuBg: '#FFFFFF',
  menuText: '#334155',
  menuLine: '#E2E8F0',
  menuOnBg: '#ECFDF5',
  menuOnText: '#047857',
  menuOnLine: 'transparent',
  menuBtnLine: '#E2E8F0',
  menuBtnText: '#334155',
  menuError: '#B91C1C',
  green: '#047857',
  greenHover: '#065F46',
  danger: '#DC2626',
  issue: '#DC2626',
  okBg: '#ECFDF5',
  okBgActive: '#D1FAE5',
  okFg: '#047857',
  softBg: '#D1FAE5',
  softFg: '#065F46',
  softDangerBg: '#FEE2E2',
  softDangerFg: '#991B1B',
  offBg: '#FEF2F2',
  offFg: '#B91C1C',
  offRow: '#F8FAFC',
  switchOff: '#CBD5E1',
  subtle: '#F8FAFC',
  dangerBg: '#FEF2F2',
  warnBg: '#F1F5F9',
  warnFg: '#475569',
  infoBg: '#EFF6FF',
  infoFg: '#1D4ED8',
  focus: '#10B981',
  chartLine: '#059669',
  chartFill: '#10B981',
  column: '#6EE7B7',
  columnHot: '#047857',
  chartDone: '#047857',
  chartPlaying: '#2563EB',
  chartStopped: '#64748B',
  tooltipBg: '#0F172A',
  disabled: '#94A3B8',
} as const;

export const T = { xs: 14, sm: 14, md: 16, tab: 18, num: 20, lg: 22, xl: 36, hero: 60 } as const;
export const W = { regular: 400, strong: 700, black: 800 } as const;
export const RADIUS = { sm: 8, md: 12, lg: 20, pill: 999 } as const;
export const POP_SHADOW = '0 8px 28px rgba(15, 23, 42, 0.2)';
export const LAYER_SHADOW = '0 16px 48px rgba(15, 23, 42, 0.22)';
export const NUM: CSSProperties = { fontVariantNumeric: 'tabular-nums' };

/** One font for the whole back office: Sarabun, as in the owner's other back offices. */
export const SANS = "Sarabun, 'Noto Sans SC', sans-serif";

/** Text field: 44 px, hairline border, bold text. */
export const field: CSSProperties = {
  height: 44,
  padding: '0 14px',
  borderRadius: RADIUS.md,
  border: `1px solid ${C.field}`,
  background: '#FFFFFF',
  fontSize: 16,
  fontWeight: W.regular,
  color: C.ink,
  boxSizing: 'border-box',
  width: '100%',
  fontFamily: SANS,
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

export const MODE_TH: Record<Mode, string> = { easy: 'ง่าย', medium: 'ปานกลาง', hard: 'ยาก' };

export const ROLE_TH = { admin: 'tester', staff: 'พนักงาน' } as const;

export const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** 'YYYY-MM-DD' (a Bangkok calendar date from the server) → '4 ธ.ค. 2569'. */
export function thaiDate(ymd: string, withYear = true): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd ?? '');
  if (!m) return ymd ?? '';
  const s = `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}`;
  return withYear ? `${s} ${Number(m[1]) + 543}` : s;
}

const CLOCK = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit' });

export function clockText(at: number | string | Date): string {
  return CLOCK.format(new Date(at));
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
