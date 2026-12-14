// Number / time / label helpers shared by AdminDashboard, AdminFinance and AdminSettings (Thai back office).
import type { AdminOrderRow, OrderStatus, PayMethod } from '@bcq/shared';

/** 38160 → "38,160" (the design writes numbers with a thousands comma) */
export const fmt = (n: number | null | undefined) => (n == null ? '–' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 }));

export const money = (n: number | null | undefined) => (n == null ? '–' : Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const TZ = 'Asia/Bangkok';
/** ISO → "14:35" Bangkok */
export const bkkTime = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
const MONTHS_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const bkkDateTime = (iso: string) => {
  const [y, m, d] = bkkDate(iso).split('-').map(Number);
  return `${d} ${MONTHS_TH[m - 1]} ${y + 543} ${bkkTime(iso)}`;
};
/** ISO → "YYYY-MM-DD" Bangkok */
export const bkkDate = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(iso));

export const KIND_TH = { drink: 'เครื่องดื่ม', food: 'อาหาร', souvenir: 'ของที่ระลึก', plants: 'ต้นไม้', other: 'อื่น ๆ' } as const;

export const METHOD_TH: Record<PayMethod, string> = { promptpay: 'PromptPay', card: 'บัตร', invoice: 'ใบแจ้งหนี้' };

/** pill text + background of an order status (design: ชำระแล้ว #E4EFE3, รอชำระ #F7E6B8, คืนเงินแล้ว #F6DDD6) */
export const STATUS_PILL: Record<OrderStatus, [string, string]> = {
  paid: ['ชำระแล้ว', '#E4EFE3'],
  pending: ['รอชำระ', '#F7E6B8'],
  invoiced: ['รอชำระ', '#F7E6B8'],
  refunded: ['คืนเงินแล้ว', '#F6DDD6'],
  partially_refunded: ['คืนบางส่วน', '#F6DDD6'],
  failed: ['ไม่สำเร็จ', '#ECE7DC'],
};

/** "ทีม 6 ที่นั่ง" · "คนเดียว ผู้ใหญ่" · "โรงเรียน 40 ที่นั่ง" */
export function orderKind(o: Pick<AdminOrderRow, 'kind' | 'age_price' | 'seats'>): string {
  if (o.kind === 'solo') return `คนเดียว ${o.age_price === 'child' ? 'เด็ก' : 'ผู้ใหญ่'}`;
  return `${o.kind === 'team' ? 'ทีม' : 'โรงเรียน'} ${fmt(o.seats)} ที่นั่ง`;
}

/** buyer column: the school name for school orders, else the buyer's nickname */
export const buyerName = (o: Pick<AdminOrderRow, 'kind' | 'group_name' | 'buyer'>) => (o.kind === 'school' && o.group_name ? o.group_name : o.buyer.nickname);
