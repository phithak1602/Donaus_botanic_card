// Shared helpers of the finance back office: date ranges (Bangkok days), order rows, settings.admin / settings.payment
// with defaults (a database without migration 006 still works), CSV writing.
import type { Response } from 'express';
import { z } from 'zod';
import type { AdminOrderRow, AdminRefundRow, FinanceRange, Mode, OrderKind, OrderStatus, PayMethod, Settings } from '@bcq/shared';
import { zonedDate, zonedTimeToUtc } from '@bcq/shared';
import { json, q, type Db } from '../../db';
import { bad } from '../../lib/errors';
import { maskPhone, normalisePhone } from '../../lib/phone';
import { now } from '../../lib/time';
import { tz } from '../../settings';
import { addDays } from '../checkins/qr';
import { csvCell } from '../shop';

// ── settings with defaults ──

export interface AdminCfg {
  busy_players: number;
  bar_max_players: number;
  camera_issue_pct: number;
  camera_issue_min_plays: number;
  gp_adjust_max: number;
  avg_step_min_plays: number;
  avg_step_days: number;
}
export const ADMIN_DEFAULTS: AdminCfg = {
  busy_players: 25,
  bar_max_players: 40,
  camera_issue_pct: 20,
  camera_issue_min_plays: 5,
  gp_adjust_max: 5000,
  avg_step_min_plays: 20,
  avg_step_days: 30,
};
export interface PaymentCfg {
  promptpay_qr_minutes: number;
  card_pending_minutes: number;
}
export const PAYMENT_DEFAULTS: PaymentCfg = { promptpay_qr_minutes: 10, card_pending_minutes: 30 };

/** Merge a settings object over defaults, keeping only positive finite numbers (a bad row never breaks a page). */
function numbers<T extends object>(raw: unknown, defaults: T): T {
  const out = { ...defaults } as Record<string, number>;
  if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (k in out && typeof v === 'number' && Number.isFinite(v) && v >= 0) out[k] = v;
    }
  }
  return out as T;
}
export const adminCfg = (s: Settings) => numbers((s as unknown as Record<string, unknown>).admin, ADMIN_DEFAULTS);
export const paymentCfg = (s: Settings) => numbers((s as unknown as Record<string, unknown>).payment, PAYMENT_DEFAULTS);
export const freePlay = (s: Settings): boolean => s.payment?.free_play === true;

// ── date ranges ──

const ymd = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const rangeQuery = z.object({ from: ymd.optional(), to: ymd.optional() });
export const MAX_RANGE_DAYS = 92;

export interface UtcRange extends FinanceRange {
  start: Date;
  end: Date;
}

/** ?from&to (Bangkok days, inclusive; default today) → UTC [start, end). */
export function parseRange(query: unknown, s: Settings, at = now()): UtcRange {
  const r = rangeQuery.parse(query);
  const day = zonedDate(at, tz(s));
  const from = r.from ?? r.to ?? day;
  const to = r.to ?? (r.from ? r.from : day);
  if (from > to) throw bad('RANGE_INVALID', 'from is after to');
  const start = zonedTimeToUtc(from, '00:00', tz(s));
  const end = zonedTimeToUtc(addDays(to, 1), '00:00', tz(s));
  if (end.getTime() - start.getTime() > MAX_RANGE_DAYS * 86_400_000 + 3_600_000) throw bad('RANGE_TOO_LONG', `at most ${MAX_RANGE_DAYS} days`);
  return { from, to, start, end };
}

/** Bangkok "YYYY-MM-DD HH:mm" of a UTC time (CSV cells). */
export function bkk(d: Date | string | null | undefined, s: Settings): string {
  if (!d) return '';
  const t = new Date(d);
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: tz(s), hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(t);
  return `${zonedDate(t, tz(s))} ${parts}`;
}

export const iso = (d: Date | string | null | undefined) => (d ? new Date(d).toISOString() : null);

// ── orders ──

/** One row per order with buyer, group and "has anyone of this order checked in". */
export const ORDER_SELECT = `
  SELECT o.id, o.order_code, o.buyer_user_id, o.kind, o.age_price, o.play_mode, o.seats, o.price_each, o.amount,
         o.method, o.gateway_ref, o.status, o.invoice, o.refunded_amount, o.paid_at, o.refunded_at, o.created_at,
         u.nickname, u.phone, u.deleted_at AS buyer_deleted,
         g.id AS group_id, g.group_name, g.seats AS group_seats, g.join_code, g.expires_at AS group_expires,
         (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id) AS members,
         EXISTS (SELECT 1 FROM runs r JOIN checkins c ON c.run_id = r.id WHERE r.order_id = o.id) AS checked_in
    FROM orders o
    JOIN users u ON u.id = o.buyer_user_id
    LEFT JOIN player_groups g ON g.id = (SELECT MIN(g2.id) FROM player_groups g2 WHERE g2.order_id = o.id)`;

export interface OrderDbRow {
  id: number;
  order_code: string;
  buyer_user_id: number;
  kind: OrderKind;
  age_price: 'adult' | 'child' | 'group';
  play_mode: Mode;
  seats: number;
  price_each: number | string;
  amount: number | string;
  method: PayMethod;
  gateway_ref: string | null;
  status: OrderStatus;
  invoice: unknown;
  refunded_amount: number | string;
  paid_at: Date | null;
  refunded_at: Date | null;
  created_at: Date;
  nickname: string;
  phone: string;
  buyer_deleted: Date | null;
  group_id: number | null;
  group_name: string | null;
  group_seats: number | null;
  join_code: string | null;
  group_expires: Date | null;
  members: number | null;
  checked_in: number;
}

export interface InvoiceInfo {
  org?: string;
  tax_id?: string;
  email?: string;
  due_date?: string;
  group_name?: string;
}
export const invoiceOf = (r: Pick<OrderDbRow, 'invoice'>): InvoiceInfo => json<InvoiceInfo | null>(r.invoice, null) ?? {};

export const REFUNDABLE: OrderStatus[] = ['paid', 'partially_refunded'];

/** Unused seats of a group order that may be refunded (seats left in the group − members). */
export function unusedSeats(r: OrderDbRow): number {
  if (!REFUNDABLE.includes(r.status) || r.group_id == null) return 0;
  return Math.max(0, Number(r.group_seats ?? 0) - Number(r.members ?? 0));
}

export function toOrderRow(r: OrderDbRow, s: Settings): AdminOrderRow {
  const inv = invoiceOf(r);
  const day = zonedDate(now(), tz(s));
  const due = r.status === 'invoiced' ? (inv.due_date ?? null) : null;
  return {
    id: Number(r.id),
    order_code: r.order_code,
    created_at: iso(r.created_at)!,
    paid_at: iso(r.paid_at),
    buyer: { id: Number(r.buyer_user_id), nickname: r.buyer_deleted ? 'ผู้เล่นที่ลบบัญชี' : r.nickname, phone_masked: maskPhone(r.phone ?? '') },
    group_name: r.group_name ?? inv.org ?? inv.group_name ?? null,
    kind: r.kind,
    age_price: r.age_price,
    mode: r.play_mode,
    seats: Number(r.seats),
    price_each: Number(r.price_each),
    amount: Number(r.amount),
    refunded_amount: Number(r.refunded_amount ?? 0),
    method: r.method,
    status: r.status,
    can_refund_full: REFUNDABLE.includes(r.status) && !Number(r.checked_in),
    refundable_seats: unusedSeats(r),
    invoice_due: due,
    invoice_overdue: !!due && due < day,
  };
}

export async function refundRows(db: Db, where: string, params: unknown[]): Promise<AdminRefundRow[]> {
  const rows = await q<any>(
    db,
    `SELECT f.*, o.order_code, u.nickname, u.deleted_at, st.display_name AS staff_name
       FROM order_refunds f
       JOIN orders o ON o.id = f.order_id
       JOIN users u ON u.id = o.buyer_user_id
       LEFT JOIN staff_users st ON st.id = f.staff_id
      WHERE ${where}
      ORDER BY f.created_at DESC, f.id DESC`,
    params,
  );
  return rows.map((f) => ({
    id: Number(f.id),
    order_id: Number(f.order_id),
    order_code: f.order_code,
    buyer_nickname: f.deleted_at ? 'ผู้เล่นที่ลบบัญชี' : f.nickname,
    kind: f.kind,
    seats: Number(f.seats),
    amount: Number(f.amount),
    reason: f.reason,
    outage: !!Number(f.outage),
    gp_reversed: Number(f.gp_reversed),
    provider: f.provider,
    refund_ref: f.refund_ref ?? null,
    staff_name: f.staff_name ?? `#${f.staff_id}`,
    created_at: iso(f.created_at)!,
  }));
}

/**
 * Phone digits to search with (suffix match): "0812345678", "081-234-5678", "+66812345678", the last 4+ digits
 * ("4521") or a masked number as shown by the back office ("08x-xxx-4521" → "4521"). null = not a phone search.
 */
export function phoneTail(text: string): string | null {
  const t = text.trim();
  if (!/^[0-9xX\s\-+().]+$/.test(t)) return null;
  const full = normalisePhone(t);
  if (full) return full;
  const tail = (t.split(/[xX]/).pop() ?? '').replace(/\D/g, '');
  return tail.length >= 4 ? tail.slice(-10) : null;
}

// ── CSV ──

const BOM = String.fromCharCode(0xfeff);
export function sendCsv(res: Response, filename: string, head: string[], rows: unknown[][]) {
  const lines = [head.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))];
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${filename}"`);
  res.set('Cache-Control', 'no-store');
  res.send(BOM + lines.join('\r\n') + '\r\n');
}

export const KIND_TH: Record<OrderKind, string> = { solo: 'คนเดียว', team: 'ทีม', school: 'โรงเรียน' };
export const METHOD_TH: Record<PayMethod, string> = { promptpay: 'PromptPay', card: 'บัตร', invoice: 'ใบแจ้งหนี้', free: 'ฟรี' };
export const STATUS_TH: Record<OrderStatus, string> = {
  pending: 'รอชำระ',
  invoiced: 'รอชำระ (ใบแจ้งหนี้)',
  paid: 'ชำระแล้ว',
  failed: 'ไม่สำเร็จ',
  refunded: 'คืนเงินแล้ว',
  partially_refunded: 'คืนเงินบางส่วน',
};
