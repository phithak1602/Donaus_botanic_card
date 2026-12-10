// Payment webhook (POST /webhooks/payment) and the mock checkout page (PAYMENT_PROVIDER=mock only).
// Every webhook call is stored in payment_events, accepted or not. Fulfilment is idempotent.
import express, { Router, type Request } from 'express';
import { z } from 'zod';
import { config } from '../../config';
import { exec, getPool } from '../../db';
import { ah, AppError, bad, notFound, unauthorized } from '../../lib/errors';
import { limiter, parse } from '../../lib/http';
import { paymentProvider, payReturnPath, type WebhookEvent } from '../../lib/payment';
import { now } from '../../lib/time';
import { fulfilOrder } from '../orders/fulfil';
import { orderByCode, type OrderRow } from '../orders/service';

export const paymentsRouter = Router();

async function logEvent(orderId: number | null, provider: string, eventType: string, payload: unknown) {
  await exec(getPool(), 'INSERT INTO payment_events (order_id, provider, event_type, payload, received_at) VALUES (?, ?, ?, ?, ?)', [
    orderId,
    provider.slice(0, 40),
    eventType.slice(0, 60),
    JSON.stringify(payload ?? {}),
    now(),
  ]);
}

// ── POST /webhooks/payment ──────────────────────────────────────────────────────────────────
paymentsRouter.post(
  '/webhooks/payment',
  limiter({ windowMs: 60_000, limit: 120 }),
  ah(async (req, res) => {
    const c = config();
    const provider = paymentProvider();
    const body = req.body ?? {};
    let authentic: boolean;
    if (provider.name === 'mock') {
      // unsigned test events, never in production
      authentic = c.NODE_ENV !== 'production' && body.provider === 'mock';
    } else {
      authentic = provider.verifyWebhook((req as Request & { rawBody?: Buffer }).rawBody, req.get('x-bcq-signature') ?? undefined);
    }
    let ev: WebhookEvent | null;
    try {
      ev = provider.parseWebhook(body);
    } catch {
      ev = null;
    }
    const order: OrderRow | null = ev ? await orderByCode(getPool(), ev.orderCode) : null;
    const amountMismatch = !!(order && ev && ev.amount != null && Math.abs(ev.amount - Number(order.amount)) > 0.001);
    const eventType = !authentic ? 'rejected_signature' : !ev ? 'invalid_body' : amountMismatch ? 'amount_mismatch' : ev.eventType;
    await logEvent(order ? Number(order.id) : null, provider.name, eventType, body);

    if (!authentic) throw unauthorized('BAD_SIGNATURE');
    if (!ev) throw bad('VALIDATION', 'Invalid webhook body');
    if (!order) throw notFound('ORDER_NOT_FOUND');
    if (amountMismatch) throw bad('AMOUNT_MISMATCH', 'Paid amount does not match the order');
    const r = await fulfilOrder(Number(order.id), ev.status, { gatewayRef: ev.gatewayRef });
    res.json({ ok: true, status: r.status, changed: r.changed });
  }),
);

// ── mock checkout ───────────────────────────────────────────────────────────────────────────
function requireMock() {
  if (config().PAYMENT_PROVIDER !== 'mock') throw notFound('NOT_FOUND');
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const codeParam = z.object({ code: z.string().min(1).max(20) });

function checkoutPage(o: OrderRow): string {
  const code = esc(o.order_code);
  const amount = Number(o.amount).toLocaleString('th-TH');
  const action = `/api/payments/mock/checkout/${encodeURIComponent(o.order_code)}`;
  const open = o.status === 'pending' || o.status === 'failed';
  const btn = 'display:block;width:100%;min-height:56px;margin:12px 0;border:0;border-radius:14px;font:600 18px system-ui,sans-serif;cursor:pointer';
  return `<!DOCTYPE html>
<html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ชำระเงินจำลอง ${code}</title></head>
<body style="margin:0;background:#F4EFE3;font:16px system-ui,sans-serif;color:#1B3B2B">
<main style="max-width:420px;margin:0 auto;padding:24px 20px">
<p style="background:#FCE9B8;border-radius:10px;padding:10px 12px;font-size:14px">หน้าจำลองการชำระเงิน (PAYMENT_PROVIDER=mock) ไม่มีการตัดเงินจริง</p>
<h1 style="font-size:22px;margin:16px 0 4px">คำสั่งซื้อ ${code}</h1>
<p style="margin:0 0 4px">${esc(o.kind)} ${Number(o.seats)} ที่นั่ง ${esc(o.method)}</p>
<p style="font-size:28px;font-weight:700;margin:8px 0 16px">฿${amount}</p>
${
  open
    ? `<form method="post" action="${action}"><input type="hidden" name="result" value="paid">
<button type="submit" style="${btn};background:#2E7D4F;color:#fff">จ่ายสำเร็จ</button></form>
<form method="post" action="${action}"><input type="hidden" name="result" value="failed">
<button type="submit" style="${btn};background:#fff;color:#B3261E;border:2px solid #B3261E">จ่ายไม่สำเร็จ</button></form>`
    : `<p style="font-weight:600">คำสั่งซื้อนี้อยู่ในสถานะ ${esc(o.status)} แล้ว</p>
<p><a href="${esc(payReturnPath(Number(o.id), o.status === 'paid' || o.status === 'invoiced'))}">กลับไปที่เกม</a></p>`
}
</main></body></html>`;
}

paymentsRouter.get(
  '/payments/mock/checkout/:code',
  ah(async (req, res) => {
    requireMock();
    const { code } = parse(codeParam, req.params);
    const o = await orderByCode(getPool(), code);
    if (!o) throw notFound('ORDER_NOT_FOUND');
    res.set('Cache-Control', 'no-store').type('html').send(checkoutPage(o));
  }),
);

paymentsRouter.post(
  '/payments/mock/checkout/:code',
  express.urlencoded({ extended: false, limit: '4kb' }),
  ah(async (req, res) => {
    requireMock();
    const { code } = parse(codeParam, req.params);
    const { result } = parse(z.object({ result: z.enum(['paid', 'failed']) }), req.body);
    const o = await orderByCode(getPool(), code);
    if (!o) throw notFound('ORDER_NOT_FOUND');
    if (o.method === 'invoice') throw new AppError('METHOD_NOT_ALLOWED', 400, 'Invoice orders are not paid here');
    await logEvent(Number(o.id), 'mock', `checkout_${result}`, { order_code: o.order_code, result });
    const r = await fulfilOrder(Number(o.id), result);
    // the in-app buttons of the Payment page send JSON; the checkout page posts a form and follows the redirect
    if (req.is('application/json')) return void res.json({ order_id: Number(o.id), status: r.status });
    res.redirect(303, payReturnPath(Number(o.id), r.status === 'paid'));
  }),
);
