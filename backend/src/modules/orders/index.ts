// POST /orders, GET /orders/:id (04 §7). Prices and seat ranges come from settings.
import { Router } from 'express';
import { z } from 'zod';
import { checkNickname, checkSeats, MODES, orderTotal, zonedDate, type CreateOrderResponse } from '@bcq/shared';
import { exec, getPool } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah, bad, conflict, notFound } from '../../lib/errors';
import { byPlayer, idParam, limiter, parse } from '../../lib/http';
import { isDuplicateKey, randomCode } from '../../lib/codes';
import { paymentProvider } from '../../lib/payment';
import { freePlay, paymentCfg } from '../admin-finance/service';
import { closeOfToday, now } from '../../lib/time';
import { settings, tz } from '../../settings';
import { sessionUser } from '../users/service';
import { requireSeason, usableRun } from '../runs/service';
import { fulfilOrder } from './fulfil';
import { orderById, toOrderView, type OrderExtra } from './service';

export const ordersRouter = Router();

/** School invoices are due this many days after the order (03 §5 "ชำระภายใน 7 วัน"). */
export const INVOICE_DUE_DAYS = 7;

const createBody = z.object({
  kind: z.enum(['solo', 'team', 'school']),
  mode: z.enum(MODES),
  seats: z.number().int(),
  method: z.enum(['promptpay', 'card', 'invoice', 'free']),
  group_name: z.string().max(200).optional(),
  invoice: z
    .object({
      org: z.string().trim().min(1).max(160),
      tax_id: z.string().trim().min(1).max(30),
      email: z.string().trim().email().max(160),
    })
    .optional(),
});

async function insertOrder(fields: Record<string, unknown>, datePart: string): Promise<{ id: number; code: string }> {
  const cols = Object.keys(fields);
  for (let i = 0; i < 20; i++) {
    const code = `BCQ-${datePart}-${randomCode(4)}`;
    try {
      const r = await exec(
        getPool(),
        `INSERT INTO orders (order_code, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`,
        [code, ...Object.values(fields)],
      );
      return { id: r.insertId, code };
    } catch (e) {
      if (!isDuplicateKey(e)) throw e;
    }
  }
  throw new Error('could not find a free order code');
}

ordersRouter.post(
  '/orders',
  requirePlayer,
  limiter({ windowMs: 60_000, limit: 20, key: byPlayer }),
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const body = parse(createBody, req.body);
    const s = await settings();
    const at = now();

    const free = freePlay(s);
    if (free && body.method !== 'free') throw conflict('PAYMENT_OFF', 'Play is free for now: use method free');
    if (!free && body.method === 'free') throw bad('METHOD_NOT_ALLOWED', 'Free play is off');
    if (body.method === 'invoice' && body.kind !== 'school') throw bad('METHOD_NOT_ALLOWED', 'Invoices are for schools only');
    if (body.method === 'invoice' && !body.invoice) throw bad('VALIDATION', 'invoice details are required', [{ path: ['invoice'], message: 'Required' }]);
    const seatCheck = checkSeats(body.kind, body.seats, s.group_sizes);
    if (!seatCheck.ok) {
      const range = body.kind === 'solo' ? { min: 1, max: 1 } : s.group_sizes[body.kind];
      throw bad('SEATS_OUT_OF_RANGE', 'Seats out of range', range);
    }
    const extra: OrderExtra = {};
    if (body.kind !== 'solo') {
      // the group name is shown on leaderboards: same filter as nicknames
      const n = checkNickname(body.group_name ?? '', 100);
      if (!n.ok) {
        if (n.code === 'NICKNAME_BAD') throw bad('NICKNAME_NOT_ALLOWED', 'Group name not allowed', { field: 'group_name', reason: n.code });
        throw bad('VALIDATION', 'group_name is required', [{ path: ['group_name'], message: n.code }]);
      }
      extra.group_name = n.value;
    }
    if (body.method === 'invoice' && body.invoice) {
      Object.assign(extra, body.invoice, { due_date: zonedDate(new Date(at.getTime() + INVOICE_DUE_DAYS * 86_400_000), tz(s)) });
    }

    if (at.getTime() >= closeOfToday(s, at).getTime()) throw conflict('PARK_CLOSED', 'The park is closed for today', { close: s.park_hours.close });
    if (await usableRun(db, Number(u.id), at)) throw conflict('RUN_ALREADY_ACTIVE', 'You already have a run for today');
    await requireSeason(db, at);

    const t = free ? { ...orderTotal(body.kind, u.age_group, body.seats, s.prices), each: 0, amount: 0 } : orderTotal(body.kind, u.age_group, body.seats, s.prices);
    const datePart = zonedDate(at, tz(s)).slice(2).replace(/-/g, '');
    const { id } = await insertOrder(
      {
        buyer_user_id: u.id,
        kind: body.kind,
        age_price: t.agePrice,
        play_mode: body.mode,
        seats: body.seats,
        price_each: t.each,
        amount: t.amount,
        method: body.method,
        status: 'pending',
        invoice: Object.keys(extra).length ? JSON.stringify(extra) : null,
        created_at: at,
      },
      datePart,
    );

    const out: Partial<CreateOrderResponse> = {};
    if (body.method === 'free') {
      await fulfilOrder(id, 'paid');
    } else if (body.method === 'invoice') {
      // school invoice: the group code works now, payment within INVOICE_DUE_DAYS
      await fulfilOrder(id, 'invoiced');
    } else {
      const o = (await orderById(db, id))!;
      const provider = paymentProvider();
      if (provider.name === 'mock') out.mock_payment = true;
      const charge = await provider.createCharge({ orderId: id, orderCode: o.order_code, amount: Number(o.amount), method: body.method });
      if (charge.gatewayRef) await exec(db, 'UPDATE orders SET gateway_ref = ? WHERE id = ?', [charge.gatewayRef, id]);
      if (charge.promptpayQr) out.promptpay_qr = charge.promptpayQr;
      // the expire job fails a pending PromptPay order this long after created_at (jobs/expire-orders.ts)
      if (body.method === 'promptpay') out.promptpay_expires_at = new Date(at.getTime() + paymentCfg(s).promptpay_qr_minutes * 60_000).toISOString();
      if (charge.cardRedirectUrl) out.card_redirect_url = charge.cardRedirectUrl;
    }
    const order = await toOrderView(db, (await orderById(db, id))!);
    res.status(201).json({ order, ...out } satisfies CreateOrderResponse);
  }),
);

ordersRouter.get(
  '/orders/:id',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const { id } = parse(idParam, req.params);
    const o = await orderById(db, id);
    if (!o || Number(o.buyer_user_id) !== Number(u.id)) throw notFound('ORDER_NOT_FOUND');
    res.json(await toOrderView(db, o));
  }),
);
