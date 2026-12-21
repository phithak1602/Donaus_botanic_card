// Number / time / label helpers shared by AdminDashboard, AdminFinance and AdminSettings (Thai back office).
import type { AdminOrderRow, OrderStatus, PayMethod } from '@bcq/shared';
import { thaiDate } from '../_shared/ui';
import type { PillTone } from '../_shared/kit';

/** 38160 → "38,160" (the design writes numbers with a thousands comma) */
export const fmt = (n: number | null | undefined) =>
  n == null ? '–' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

export const money = (n: number | null | undefined) =>
  n == null ? '–' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const TZ = 'Asia/Bangkok';
/** ISO → "14:35" Bangkok */
export const bkkTime = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    new Date(iso),
  );
export const bkkDateTime = (iso: string) => `${thaiDate(bkkDate(iso))} ${bkkTime(iso)}`;
/** ISO → "YYYY-MM-DD" Bangkok */
export const bkkDate = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));

export const KIND_TH = {
  drink: 'เครื่องดื่ม',
  food: 'อาหาร',
  souvenir: 'ของที่ระลึก',
  plants: 'ต้นไม้',
  other: 'อื่น ๆ',
} as const;

export const METHOD_TH: Record<PayMethod, string> = {
  promptpay: 'PromptPay',
  card: 'บัตร',
  invoice: 'ใบแจ้งหนี้',
  free: 'ฟรี',
};

export const STATUS_PILL: Record<OrderStatus, [string, PillTone]> = {
  paid: ['ชำระแล้ว', 'ok'],
  pending: ['รอชำระ', 'warn'],
  invoiced: ['รอชำระ', 'warn'],
  refunded: ['คืนเงินแล้ว', 'danger'],
  partially_refunded: ['คืนบางส่วน', 'danger'],
  failed: ['ไม่สำเร็จ', 'neutral'],
};

/** "ทีม 6 ที่นั่ง" · "คนเดียว ผู้ใหญ่" · "โรงเรียน 40 ที่นั่ง" */
export function orderKind(o: Pick<AdminOrderRow, 'kind' | 'age_price' | 'seats'>): string {
  if (o.kind === 'solo') return `คนเดียว ${o.age_price === 'child' ? 'เด็ก' : 'ผู้ใหญ่'}`;
  return `${o.kind === 'team' ? 'ทีม' : 'โรงเรียน'} ${fmt(o.seats)} ที่นั่ง`;
}

/** buyer column: the school name for school orders, else the buyer's nickname */
export const buyerName = (o: Pick<AdminOrderRow, 'kind' | 'group_name' | 'buyer'>) =>
  o.kind === 'school' && o.group_name ? o.group_name : o.buyer.nickname;
