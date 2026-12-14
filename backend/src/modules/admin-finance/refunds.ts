// Refunds (04 §7, docs/08 AdminFinance "คืนเงิน (เต็ม/ตามที่นั่ง)"), school invoices received, refund candidates.
//   full  : every run of the order → refunded, the group join code closes. Only while nobody of the order has checked
//           in, unless the admin marks a system outage ("ระบบล่มจนเล่นไม่ได้").
//   seats : unused group seats (seats − members) one by one; the group loses those seats.
// One transaction: order, runs, group, order_refunds, GP taken back from refunded runs (GP is worth money at the
// shops: 04 §8), payment_events, audit_log, then the payment provider call last so a provider error rolls it all back.
import type { PoolConnection } from 'mysql2/promise';
import { Router } from 'express';
import { z } from 'zod';
import type { AdminRefundCandidate, Settings } from '@bcq/shared';
import { exec, getPool, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { ah, conflict, notFound } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { addGp, balance, lockUser } from '../../lib/ledger';
import { log } from '../../lib/log';
import { paymentProvider } from '../../lib/payment';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { staffSession } from '../admin/staff';
import { BONUS_VOID_REF, PLAY_VOID_REF } from '../admin-review/service';
import { orderDetail } from './orders';
import { ORDER_SELECT, REFUNDABLE, parseRange, refundRows, toOrderRow, unusedSeats, type OrderDbRow } from './service';

export const refundsRouter = Router();

const cents = (v: number | string) => Math.round(Number(v) * 100);

const refundBody = z
  .object({
    kind: z.enum(['full', 'seats']),
    seats: z.number().int().positive().optional(),
    reason: z.string().trim().min(3).max(255),
    outage: z.boolean().optional(),
    /** invoice orders: bank transfer reference of the money sent back */
    reference: z.string().trim().max(100).optional(),
  })
  .strict()
  .refine((b) => b.kind === 'full' || b.seats != null, { message: 'seats is required', path: ['seats'] });

/** GP a set of runs paid out: check-ins, station/explorer plays and run bonuses (net of earlier reversals), per player. */
async function runGp(conn: PoolConnection, runIds: number[]): Promise<Map<number, number>> {
  if (!runIds.length) return new Map();
  const rows = await q<{ user_id: number; gp: number }>(
    conn,
    `SELECT l.user_id, SUM(l.delta) AS gp FROM gp_ledger l
      WHERE (l.ref_type = 'checkin' AND l.ref_id IN (SELECT id FROM checkins WHERE run_id IN (?)))
         OR (l.ref_type IN ('play', ?) AND l.ref_id IN (SELECT id FROM plays WHERE run_id IN (?)))
         OR (l.ref_type IN ('run', ?, ?) AND l.ref_id IN (?))
      GROUP BY l.user_id`,
    [runIds, PLAY_VOID_REF, runIds, BONUS_VOID_REF.complete_bonus, BONUS_VOID_REF.perfect_bonus, runIds],
  );
  return new Map(rows.map((r) => [Number(r.user_id), Number(r.gp)]));
}

export async function refundOrder(orderId: number, staffId: number, raw: unknown): Promise<number> {
  const body = parse(refundBody, raw);
  const at = now();
  const refundId = await tx(async (conn) => {
    const lock = await one<{ id: number }>(conn, 'SELECT id FROM orders WHERE id = ? FOR UPDATE', [orderId]);
    if (!lock) throw notFound('ORDER_NOT_FOUND');
    await exec(conn, 'SELECT id FROM player_groups WHERE order_id = ? FOR UPDATE', [orderId]);
    const o = (await one<OrderDbRow>(conn, `${ORDER_SELECT} WHERE o.id = ?`, [orderId]))!;
    if (!REFUNDABLE.includes(o.status)) throw conflict('NOT_REFUNDABLE', 'Only paid orders can be refunded', { status: o.status });

    const left = cents(o.amount) - cents(o.refunded_amount);
    const prevSeats = await one<{ n: number | null }>(conn, 'SELECT SUM(seats) AS n FROM order_refunds WHERE order_id = ?', [orderId]);
    let seats: number;
    let amountC: number;
    let runIds: number[] = [];
    if (body.kind === 'full') {
      if (Number(o.checked_in) && !body.outage)
        throw conflict('ALREADY_CHECKED_IN', 'Someone of this order has checked in: full refund only for a system outage');
      seats = Math.max(1, Number(o.seats) - Number(prevSeats?.n ?? 0));
      amountC = left;
      runIds = (await q<{ id: number }>(conn, "SELECT id FROM runs WHERE order_id = ? AND status <> 'refunded'", [orderId])).map((r) => Number(r.id));
    } else {
      const free = unusedSeats(o);
      if (o.group_id == null || free === 0) throw conflict('NO_UNUSED_SEATS', 'This order has no unused seats', { unused: 0 });
      if (body.seats! > free) throw conflict('SEATS_OUT_OF_RANGE', 'More seats than are unused', { unused: free });
      seats = body.seats!;
      amountC = Math.min(left, seats * cents(o.price_each));
    }
    if (amountC <= 0) throw conflict('NOT_REFUNDABLE', 'Nothing left to refund', { status: o.status });
    const amount = amountC / 100;
    const isFull = body.kind === 'full' || amountC >= left;
    const provider = o.method === 'invoice' ? 'manual' : paymentProvider().name;

    const ins = await exec(
      conn,
      `INSERT INTO order_refunds (order_id, kind, seats, amount, reason, outage, runs, gp_reversed, provider, refund_ref, staff_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      [orderId, body.kind, seats, amount, body.reason, body.outage ? 1 : 0, runIds.length ? JSON.stringify(runIds) : null, provider, null, staffId, at],
    );
    const refundId = ins.insertId;

    // order
    await exec(conn, 'UPDATE orders SET refunded_amount = refunded_amount + ?, status = ?, refunded_at = ? WHERE id = ?', [
      amount,
      isFull ? 'refunded' : 'partially_refunded',
      at,
      orderId,
    ]);
    // runs and group
    if (runIds.length) {
      await exec(conn, "UPDATE runs SET status = 'refunded' WHERE id IN (?)", [runIds]);
      if (o.group_id != null) await exec(conn, 'UPDATE player_groups SET expires_at = LEAST(expires_at, ?) WHERE id = ?', [at, o.group_id]);
    } else if (body.kind === 'seats') {
      await exec(conn, 'UPDATE player_groups SET seats = seats - ? WHERE id = ?', [seats, o.group_id]);
    }
    // GP the refunded runs paid out goes back (never below a balance of 0)
    let reversed = 0;
    const earned = await runGp(conn, runIds);
    for (const [userId, gp] of [...earned.entries()].sort((a, b) => a[0] - b[0])) {
      if (gp <= 0) continue;
      await lockUser(conn, userId);
      const take = Math.min(gp, await balance(conn, userId));
      if (take <= 0) continue;
      await addGp(conn, {
        userId,
        delta: -take,
        reason: 'staff_adjust',
        refType: 'refund',
        refId: refundId,
        staffId,
        note: `คืนเงิน ${o.order_code}: ยกเลิก GP ของรอบที่คืนเงิน`.slice(0, 255),
      });
      reversed -= take;
    }
    if (reversed) await exec(conn, 'UPDATE order_refunds SET gp_reversed = ? WHERE id = ?', [reversed, refundId]);

    await audit(conn, {
      actorType: 'staff',
      actorId: staffId,
      action: 'order_refund',
      target: `order:${orderId}`,
      payload: { refund_id: refundId, kind: body.kind, seats, amount, reason: body.reason, outage: !!body.outage, runs: runIds, gp_reversed: reversed },
    });

    // money last: a refused refund rolls back everything above
    let refundRef: string | null = body.reference ?? null;
    if (provider !== 'manual') {
      refundRef = (await paymentProvider().refund({ orderCode: o.order_code, gatewayRef: o.gateway_ref, amount, reason: body.reason })).refundRef;
    }
    await exec(conn, 'UPDATE order_refunds SET refund_ref = ? WHERE id = ?', [refundRef, refundId]);
    await exec(conn, 'INSERT INTO payment_events (order_id, provider, event_type, payload, received_at) VALUES (?, ?, ?, ?, ?)', [
      orderId,
      provider,
      'refund',
      JSON.stringify({ refund_id: refundId, amount, seats, kind: body.kind, refund_ref: refundRef }),
      at,
    ]);
    return refundId;
  }).catch((e) => {
    if ((e as { code?: string })?.code === 'PAYMENT_GATEWAY_ERROR') log.warn({ orderId }, 'refund refused by the gateway: nothing changed');
    throw e;
  });
  return refundId;
}

/** Paid runs nobody can use and nobody checked in with: a second run of the same player that day, or paid after close. */
export async function refundCandidates(db: Db, s: Settings, at = now()): Promise<AdminRefundCandidate[]> {
  const rows = await q<OrderDbRow & { why: AdminRefundCandidate['why'] }>(
    db,
    `${ORDER_SELECT.replace('SELECT o.id,', "SELECT CASE WHEN br.valid_until <= o.paid_at THEN 'after_close' ELSE 'duplicate' END AS why, o.id,")}
      JOIN runs br ON br.order_id = o.id AND br.user_id = o.buyer_user_id AND br.status <> 'refunded'
     WHERE o.status = 'paid' AND o.paid_at >= ?
       AND NOT EXISTS (SELECT 1 FROM runs r3 JOIN checkins c3 ON c3.run_id = r3.id WHERE r3.order_id = o.id)
       AND (br.valid_until <= o.paid_at
            OR EXISTS (SELECT 1 FROM runs r2 WHERE r2.user_id = br.user_id AND r2.play_date = br.play_date AND r2.id <> br.id
                         AND r2.status <> 'refunded'
                         AND (r2.id < br.id OR EXISTS (SELECT 1 FROM checkins c2 WHERE c2.run_id = r2.id))))
     ORDER BY o.paid_at DESC
     LIMIT 100`,
    [new Date(at.getTime() - 30 * 86_400_000)],
  );
  return rows.map((r) => ({ order: toOrderRow(r, s), why: r.why }));
}

refundsRouter.post(
  '/admin/orders/:id/refund',
  ...staffSession('admin'),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const refundId = await refundOrder(id, req.staff!.sub, req.body);
    const s = await settings();
    const [refund] = await refundRows(getPool(), 'f.id = ?', [refundId]);
    res.json({ refund, order: await orderDetail(getPool(), s, id) });
  }),
);

const invoicePaidBody = z.object({ reference: z.string().trim().max(100).optional() }).strict();

/** School invoice received (bank transfer): invoiced → paid. The run and group already exist since the order. */
refundsRouter.post(
  '/admin/orders/:id/invoice-paid',
  ...staffSession('admin'),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { reference } = parse(invoicePaidBody, req.body ?? {});
    const at = now();
    await tx(async (conn) => {
      const o = await one<{ id: number; status: string; method: string; amount: number }>(conn, 'SELECT id, status, method, amount FROM orders WHERE id = ? FOR UPDATE', [id]);
      if (!o) throw notFound('ORDER_NOT_FOUND');
      if (o.status !== 'invoiced') throw conflict('NOT_INVOICED', 'Only an unpaid invoice can be marked paid', { status: o.status });
      await exec(conn, "UPDATE orders SET status = 'paid', paid_at = ?, gateway_ref = COALESCE(?, gateway_ref) WHERE id = ?", [at, reference ?? null, id]);
      await exec(conn, 'INSERT INTO payment_events (order_id, provider, event_type, payload, received_at) VALUES (?, ?, ?, ?, ?)', [
        id,
        'invoice',
        'invoice_paid',
        JSON.stringify({ reference: reference ?? null, staff_id: req.staff!.sub }),
        at,
      ]);
      await audit(conn, { actorType: 'staff', actorId: req.staff!.sub, action: 'invoice_paid', target: `order:${id}`, payload: { amount: Number(o.amount), reference: reference ?? null } });
    });
    res.json(await orderDetail(getPool(), await settings(), id));
  }),
);

refundsRouter.get(
  '/admin/refunds',
  ...staffSession('admin'),
  ah(async (req, res) => {
    const s = await settings();
    const r = parseRange(req.query, s);
    res.json({ from: r.from, to: r.to, rows: await refundRows(getPool(), 'f.created_at >= ? AND f.created_at < ?', [r.start, r.end]) });
  }),
);

refundsRouter.get(
  '/admin/refunds/candidates',
  ...staffSession('admin'),
  ah(async (_req, res) => {
    res.json(await refundCandidates(getPool(), await settings()));
  }),
);
