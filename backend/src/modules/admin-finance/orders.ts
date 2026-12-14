// AdminFinance: sales summary, orders (search / filter / detail) and CSV exports. Admin only (staff: 403 ADMIN_ONLY).
// Reports never count pending or failed orders as sales: sales = paid orders by paid_at (refunded ones were sales
// too; the refund is reported on its own day). Phones are masked in every answer and file (09 PDPA).
import { Router } from 'express';
import { z } from 'zod';
import type { AdminOrderDetail, AdminOrdersPage, FinanceSummary, OrderFilter, PayMethod, Settings } from '@bcq/shared';
import { getPool, one, q, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { ah, notFound } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { maskPhone } from '../../lib/phone';
import { now, today } from '../../lib/time';
import { settings } from '../../settings';
import { staffSession } from '../admin/staff';
import {
  KIND_TH,
  METHOD_TH,
  ORDER_SELECT,
  STATUS_TH,
  bkk,
  invoiceOf,
  iso,
  parseRange,
  phoneTail,
  refundRows,
  sendCsv,
  toOrderRow,
  type OrderDbRow,
} from './service';

export const ordersRouter = Router();

const FILTERS: Record<OrderFilter, string> = {
  all: '1 = 1',
  paid: "o.status IN ('paid','partially_refunded')",
  awaiting: "o.status IN ('pending','invoiced')",
  refunded: "o.status IN ('refunded','partially_refunded')",
  failed: "o.status = 'failed'",
};

const listQuery = z.object({
  status: z.enum(['all', 'paid', 'awaiting', 'refunded', 'failed']).default('all'),
  q: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  per_page: z.coerce.number().int().min(1).max(200).default(50),
});

/** WHERE for ?q=: order code, buyer nickname, team/school name or invoice org, phone (full or last ≥4 digits). */
function searchWhere(text: string | undefined): { sql: string; params: unknown[] } {
  const t = (text ?? '').trim();
  if (!t) return { sql: '1 = 1', params: [] };
  const like = `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const parts = ['o.order_code LIKE ?', 'u.nickname LIKE ?', 'g.group_name LIKE ?', "JSON_UNQUOTE(JSON_EXTRACT(o.invoice, '$.org')) LIKE ?"];
  const params: unknown[] = [like, like, like, like];
  const tail = phoneTail(t);
  if (tail) {
    parts.push('u.phone LIKE ?');
    params.push(`%${tail}`);
  }
  return { sql: `(${parts.join(' OR ')})`, params };
}

ordersRouter.get(
  '/admin/orders',
  ...staffSession('admin'),
  ah(async (req, res) => {
    const s = await settings();
    const range = parseRange({ from: req.query.from, to: req.query.to }, s);
    const lq = parse(listQuery, req.query);
    const sw = searchWhere(lq.q);
    const db = getPool();
    const where = `o.created_at >= ? AND o.created_at < ? AND ${FILTERS[lq.status]} AND ${sw.sql}`;
    const params = [range.start, range.end, ...sw.params];
    const rows = await q<OrderDbRow>(db, `${ORDER_SELECT} WHERE ${where} ORDER BY o.created_at DESC, o.id DESC LIMIT ? OFFSET ?`, [
      ...params,
      lq.per_page,
      (lq.page - 1) * lq.per_page,
    ]);
    const total = await one<{ n: number }>(
      db,
      `SELECT COUNT(*) AS n FROM orders o JOIN users u ON u.id = o.buyer_user_id
        LEFT JOIN player_groups g ON g.id = (SELECT MIN(g2.id) FROM player_groups g2 WHERE g2.order_id = o.id)
       WHERE ${where}`,
      params,
    );
    const out: AdminOrdersPage = { from: range.from, to: range.to, rows: rows.map((r) => toOrderRow(r, s)), page: lq.page, per_page: lq.per_page, total: Number(total?.n ?? 0) };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

export async function orderDetail(db: Db, s: Settings, id: number): Promise<AdminOrderDetail> {
  const r = await one<OrderDbRow>(db, `${ORDER_SELECT} WHERE o.id = ?`, [id]);
  if (!r) throw notFound('ORDER_NOT_FOUND');
  const inv = invoiceOf(r);
  const runs = await q<{ id: number; user_id: number; nickname: string; deleted_at: Date | null; status: AdminOrderDetail['runs'][number]['status']; n: number }>(
    db,
    `SELECT r.id, r.user_id, u.nickname, u.deleted_at, r.status, (SELECT COUNT(DISTINCT c.station_id) FROM checkins c WHERE c.run_id = r.id) AS n
       FROM runs r JOIN users u ON u.id = r.user_id WHERE r.order_id = ? ORDER BY r.id`,
    [id],
  );
  const events = await q<{ event_type: string; provider: string; received_at: Date }>(
    db,
    'SELECT event_type, provider, received_at FROM payment_events WHERE order_id = ? ORDER BY id DESC LIMIT 50',
    [id],
  );
  const { org, tax_id, email, due_date } = inv;
  return {
    ...toOrderRow(r, s),
    invoice: r.method === 'invoice' || org ? { org, tax_id, email, due_date } : null,
    gateway_ref: r.gateway_ref,
    group:
      r.group_id == null
        ? null
        : { id: Number(r.group_id), join_code: r.join_code ?? '', seats: Number(r.group_seats), members: Number(r.members ?? 0), expires_at: iso(r.group_expires)! },
    runs: runs.map((x) => ({
      id: Number(x.id),
      user_id: Number(x.user_id),
      nickname: x.deleted_at ? 'ผู้เล่นที่ลบบัญชี' : x.nickname,
      status: x.status,
      is_buyer: Number(x.user_id) === Number(r.buyer_user_id),
      stations_checked_in: Number(x.n),
    })),
    refunds: await refundRows(db, 'f.order_id = ?', [id]),
    events: events.map((e) => ({ type: e.event_type, provider: e.provider, at: iso(e.received_at)! })),
  };
}

ordersRouter.get(
  '/admin/orders/:id',
  ...staffSession('admin'),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.set('Cache-Control', 'no-store');
    res.json(await orderDetail(getPool(), await settings(), id));
  }),
);

ordersRouter.get(
  '/admin/finance/summary',
  ...staffSession('admin'),
  ah(async (req, res) => {
    const s = await settings();
    const r = parseRange(req.query, s);
    const db = getPool();
    const sales = await one<{ amount: number; n: number; seats: number }>(
      db,
      `SELECT COALESCE(SUM(amount), 0) AS amount, COUNT(*) AS n, COALESCE(SUM(seats), 0) AS seats FROM orders
        WHERE paid_at >= ? AND paid_at < ? AND status IN ('paid','partially_refunded','refunded')`,
      [r.start, r.end],
    );
    const refunds = await one<{ amount: number; n: number }>(
      db,
      'SELECT COALESCE(SUM(amount), 0) AS amount, COUNT(*) AS n FROM order_refunds WHERE created_at >= ? AND created_at < ?',
      [r.start, r.end],
    );
    const disc = await one<{ baht: number; gp: number; n: number }>(
      db,
      `SELECT COALESCE(SUM(discount_baht), 0) AS baht, COALESCE(SUM(gp_used), 0) AS gp, COUNT(*) AS n FROM redemptions
        WHERE status = 'redeemed' AND redeemed_at >= ? AND redeemed_at < ?`,
      [r.start, r.end],
    );
    const aw = await q<{ method: PayMethod; n: number; amount: number; due: string | null }>(
      db,
      `SELECT method, COUNT(*) AS n, COALESCE(SUM(amount), 0) AS amount,
              MIN(JSON_UNQUOTE(JSON_EXTRACT(invoice, '$.due_date'))) AS due
         FROM orders WHERE status IN ('pending','invoiced') GROUP BY method ORDER BY method`,
    );
    const day = today(s, now());
    const overdue = await one<{ n: number }>(
      db,
      "SELECT COUNT(*) AS n FROM orders WHERE status = 'invoiced' AND JSON_UNQUOTE(JSON_EXTRACT(invoice, '$.due_date')) < ?",
      [day],
    );
    const out: FinanceSummary = {
      from: r.from,
      to: r.to,
      sales: { amount: Number(sales?.amount ?? 0), orders: Number(sales?.n ?? 0), seats: Number(sales?.seats ?? 0) },
      refunds: { count: Number(refunds?.n ?? 0), amount: Number(refunds?.amount ?? 0) },
      discounts: { baht: Number(disc?.baht ?? 0), gp: Number(disc?.gp ?? 0), count: Number(disc?.n ?? 0) },
      awaiting: {
        count: aw.reduce((a, x) => a + Number(x.n), 0),
        amount: aw.reduce((a, x) => a + Number(x.amount), 0),
        methods: aw.map((x) => x.method),
        overdue_invoices: Number(overdue?.n ?? 0),
      },
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

// ── CSV exports ─────────────────────────────────────────────────────────────────────────────

const csvType = z.object({ type: z.enum(['orders', 'refunds', 'gp-adjust', 'shops']) });

ordersRouter.get(
  '/admin/export/:type.csv',
  ...staffSession('admin'),
  ah(async (req, res) => {
    const { type } = parse(csvType, req.params);
    const s = await settings();
    const r = parseRange(req.query, s);
    const db = getPool();
    const name = `${type}-${r.from}${r.to !== r.from ? `_${r.to}` : ''}.csv`;
    await audit(db, { actorType: 'staff', actorId: req.staff!.sub, action: 'finance_export', target: `csv:${type}`, payload: { from: r.from, to: r.to } });

    if (type === 'orders') {
      const rows = await q<OrderDbRow>(db, `${ORDER_SELECT} WHERE o.created_at >= ? AND o.created_at < ? ORDER BY o.created_at, o.id`, [r.start, r.end]);
      sendCsv(
        res,
        name,
        ['เลขคำสั่งซื้อ', 'สร้างเมื่อ', 'ชำระเมื่อ', 'ผู้ซื้อ', 'เบอร์ (ปิดบางส่วน)', 'ประเภท', 'ทีม/โรงเรียน', 'ที่นั่ง', 'ราคาต่อคน', 'ยอด', 'คืนเงินแล้ว', 'ช่องทาง', 'สถานะ', 'ครบกำหนดใบแจ้งหนี้'],
        rows.map((o) => {
          const row = toOrderRow(o, s);
          return [
            o.order_code,
            bkk(o.created_at, s),
            bkk(o.paid_at, s),
            row.buyer.nickname,
            row.buyer.phone_masked,
            KIND_TH[o.kind],
            row.group_name ?? '',
            Number(o.seats),
            Number(o.price_each),
            Number(o.amount),
            Number(o.refunded_amount),
            METHOD_TH[o.method],
            STATUS_TH[o.status],
            invoiceOf(o).due_date ?? '',
          ];
        }),
      );
      return;
    }
    if (type === 'refunds') {
      const rows = await refundRows(db, 'f.created_at >= ? AND f.created_at < ?', [r.start, r.end]);
      sendCsv(
        res,
        name,
        ['เวลา', 'เลขคำสั่งซื้อ', 'ผู้ซื้อ', 'แบบ', 'ที่นั่ง', 'ยอดคืน', 'เหตุผล', 'ระบบล่ม', 'GP ที่ยกเลิก', 'ช่องทางคืน', 'เลขอ้างอิง', 'ผู้ทำรายการ'],
        rows.reverse().map((f) => [
          bkk(f.created_at, s),
          f.order_code,
          f.buyer_nickname,
          f.kind === 'full' ? 'เต็มจำนวน' : 'ตามที่นั่ง',
          f.seats,
          f.amount,
          f.reason,
          f.outage ? 'ใช่' : '',
          f.gp_reversed,
          f.provider,
          f.refund_ref ?? '',
          f.staff_name,
        ]),
      );
      return;
    }
    if (type === 'gp-adjust') {
      const rows = await q<{ created_at: Date; delta: number; note: string | null; ref_type: string | null; nickname: string; phone: string; deleted_at: Date | null; staff: string | null; user_id: number }>(
        db,
        `SELECT l.created_at, l.delta, l.note, l.ref_type, l.user_id, u.nickname, u.phone, u.deleted_at, st.display_name AS staff
           FROM gp_ledger l JOIN users u ON u.id = l.user_id LEFT JOIN staff_users st ON st.id = l.staff_id
          WHERE l.reason = 'staff_adjust' AND l.created_at >= ? AND l.created_at < ? ORDER BY l.created_at, l.id`,
        [r.start, r.end],
      );
      sendCsv(
        res,
        name,
        ['เวลา', 'ผู้เล่น', 'รหัสผู้เล่น', 'เบอร์ (ปิดบางส่วน)', 'GP', 'เหตุผล', 'ที่มา', 'ผู้ทำรายการ'],
        rows.map((l) => [
          bkk(l.created_at, s),
          l.deleted_at ? 'ผู้เล่นที่ลบบัญชี' : l.nickname,
          Number(l.user_id),
          maskPhone(l.phone ?? ''),
          Number(l.delta),
          l.note ?? '',
          l.ref_type === 'refund' ? 'คืนเงิน' : 'ปรับด้วยมือ',
          l.staff ?? '',
        ]),
      );
      return;
    }
    // shops: confirmed redemptions per shop in the range
    const rows = await q<{ name_th: string; shop_kind: string; staff: number; n: number; baht: number; gp: number }>(
      db,
      `SELECT s.name_th, s.shop_kind, (SELECT COUNT(*) FROM shop_staff ss WHERE ss.shop_id = s.id AND ss.active = 1) AS staff,
              COUNT(rd.id) AS n, COALESCE(SUM(rd.discount_baht), 0) AS baht, COALESCE(SUM(rd.gp_used), 0) AS gp
         FROM shops s
         LEFT JOIN redemptions rd ON rd.shop_id = s.id AND rd.status = 'redeemed' AND rd.redeemed_at >= ? AND rd.redeemed_at < ?
        GROUP BY s.id ORDER BY s.id`,
      [r.start, r.end],
    );
    const KIND: Record<string, string> = { drink: 'เครื่องดื่ม', food: 'อาหาร', souvenir: 'ของที่ระลึก', plants: 'ต้นไม้', other: 'อื่น ๆ' };
    sendCsv(
      res,
      name,
      ['ร้าน', 'ประเภท', 'พนักงานในระบบ', 'รายการ', 'ส่วนลด (บาท)', 'GP ที่ใช้'],
      rows.map((x) => [x.name_th, KIND[x.shop_kind] ?? x.shop_kind, Number(x.staff), Number(x.n), Number(x.baht), Number(x.gp)]),
    );
  }),
);
