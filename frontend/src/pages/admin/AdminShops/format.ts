// Thai labels and number formats of AdminShops (back office: Thai only).
import type { RankPrize, RewardKind, ShopKind, ShopStaffRole } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { errorText } from '../_shared/ui';

export const KIND_TH: Record<ShopKind, string> = {
  drink: 'เครื่องดื่ม',
  food: 'อาหาร',
  souvenir: 'ของที่ระลึก',
  plants: 'ต้นไม้และอุปกรณ์',
  other: 'อื่น ๆ',
};

export const ROLE_TH: Record<ShopStaffRole, string> = { lead: 'หัวหน้าร้าน', staff: 'พนักงาน' };

export const REWARD_KIND_TH: Record<RewardKind, string> = {
  wallpaper: 'วอลเปเปอร์',
  drink: 'เครื่องดื่ม',
  discount: 'ส่วนลด',
  seeds: 'เมล็ดหรือต้นไม้',
  card: 'การ์ดหรือเข็มกลัด',
  gift: 'ของรางวัลอื่น',
  tree: 'ต้นไม้',
};

export const BOARD_TH: Record<string, string> = { daily: 'รายวัน', season: 'ประจำฤดูกาล', alltime: 'ตลอดกาล' };

export type Prize = RankPrize & { stock?: number | null };

export const prizeName = (p: Prize) => `${BOARD_TH[p.board] ?? p.board} อันดับ ${p.ranks}`;

export function prizeFacts(p: Prize): string[] {
  const rank = `อันดับ ${p.ranks} ได้`;
  if (!p.gp && p.item) return [`${rank} ${p.item}`];
  return [`${rank} ${count(p.gp)}\u00a0GP`, ...(p.item ? [`และ ${p.item}`] : [])];
}

export function readRanks(text: string): string | null {
  const m = /^(\d{1,4})(?:\s*[-–]\s*(\d{1,4}))?$/.exec(text.trim());
  if (!m) return null;
  const from = Number(m[1]);
  const to = m[2] === undefined ? from : Number(m[2]);
  if (from < 1 || to < from) return null;
  return m[2] === undefined ? String(from) : `${from}-${to}`;
}

export function whole(text: string): number | null {
  const digits = text.replace(/[,\s]/g, '');
  return /^\d{1,7}$/.test(digits) ? Number(digits) : null;
}

export const count = (n: number) => n.toLocaleString('en-US');

/** 9860 → '9,860.00 บาท' */
export const baht = (n: number) =>
  `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท`;

const MESSAGES: Record<string, string> = {
  SHOP_CODE_TAKEN: 'รหัสร้านนี้มีร้านอื่นใช้แล้ว',
  LOGIN_TAKEN: 'ชื่อผู้ใช้นี้มีบัญชีอื่นใช้แล้ว',
  SHOP_NOT_FOUND: 'ไม่พบร้านนี้ โหลดหน้านี้ใหม่แล้วลองอีกครั้ง',
  SHOP_STAFF_NOT_FOUND: 'ไม่พบบัญชีพนักงานนี้ โหลดหน้านี้ใหม่แล้วลองอีกครั้ง',
  REWARD_NOT_FOUND: 'ไม่พบของรางวัลนี้ อาจถูกลบไปแล้ว โหลดหน้านี้ใหม่',
  REWARD_FILE_MISSING: 'เพิ่มไฟล์ที่ผู้เล่นจะได้ก่อน แล้วจึงเปิดแลก',
  IMAGE_INVALID: 'เปิดไฟล์นี้ไม่ได้ ใช้ไฟล์ PNG หรือ JPG',
  IMAGE_NOT_PORTRAIT: 'รูปนี้เป็นแนวนอน ต้องใช้รูปแนวตั้ง',
  IMAGE_TOO_DETAILED: 'รูปนี้ละเอียดเกินไป ย่อรูปแล้วเลือกใหม่',
  IMAGE_SERVICE_UNAVAILABLE: 'ตอนนี้ระบบรับไฟล์รูปไม่ได้ แจ้งผู้ดูแลระบบ',
  TOO_LARGE: 'ไฟล์ใหญ่เกิน 5 MB ย่อรูปแล้วเลือกใหม่',
};

/** Thai message for an AdminShops API error. */
export function shopErrorText(e: unknown): string {
  return (isApiError(e) && MESSAGES[e.status === 413 ? 'TOO_LARGE' : e.code]) || errorText(e);
}
