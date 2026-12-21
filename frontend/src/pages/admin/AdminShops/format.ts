// Thai labels and number formats of AdminShops (back office: Thai only).
import type { RewardKind, ShopKind, ShopStaffRole } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { errorText } from '../_shared/ui';

export const KIND_TH: Record<ShopKind, string> = {
  drink: 'เครื่องดื่ม',
  food: 'อาหาร',
  souvenir: 'ของที่ระลึก',
  plants: 'ต้นไม้',
  other: 'อื่น ๆ',
};

/** options of the kind select (the design's wording: "ต้นไม้และอุปกรณ์") */
export const KIND_OPTIONS: [ShopKind, string][] = [
  ['drink', 'เครื่องดื่ม'],
  ['food', 'อาหาร'],
  ['souvenir', 'ของที่ระลึก'],
  ['plants', 'ต้นไม้และอุปกรณ์'],
  ['other', 'อื่น ๆ'],
];

export const ROLE_TH: Record<ShopStaffRole, string> = { lead: 'หัวหน้าร้าน', staff: 'พนักงาน' };

export const REWARD_KIND_TH: Record<RewardKind, string> = {
  wallpaper: 'วอลเปเปอร์/สติกเกอร์',
  drink: 'เครื่องดื่ม',
  discount: 'ส่วนลด',
  seeds: 'เมล็ด/ต้นไม้',
  card: 'การ์ด/เข็มกลัด',
  gift: 'ของรางวัล',
};

const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

/** '2026-12' → 'ธ.ค. 2569' */
export function monthTh(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month ?? '');
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[1]) + 543}` : month;
}

export const count = (n: number) => n.toLocaleString('en-US');

/** 9860 → '9,860.00 บาท' */
export const baht = (n: number) =>
  `${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท`;

/** Thai message for an AdminShops API error. */
export function shopErrorText(e: unknown): string {
  if (isApiError(e)) {
    if (e.code === 'SHOP_CODE_TAKEN') return 'รหัสร้านนี้มีร้านอื่นใช้แล้ว';
    if (e.code === 'LOGIN_TAKEN') return 'ชื่อผู้ใช้นี้มีบัญชีอื่นใช้แล้ว';
    if (e.code === 'SHOP_NOT_FOUND') return 'ไม่พบร้านนี้';
    if (e.code === 'SHOP_STAFF_NOT_FOUND') return 'ไม่พบบัญชีพนักงานนี้';
    if (e.code === 'REWARD_NOT_FOUND') return 'ไม่พบของรางวัลนี้';
    if (e.code === 'IMAGE_INVALID') return 'ใช้ได้เฉพาะภาพ JPEG, PNG หรือ WebP';
    if (e.code === 'TOO_LARGE' || e.status === 413) return 'ภาพใหญ่เกิน 5 MB';
  }
  return errorText(e);
}
