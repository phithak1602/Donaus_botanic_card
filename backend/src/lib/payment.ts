// Payment gateway abstraction, chosen by PAYMENT_PROVIDER in .env.
//
// mock: no gateway. PromptPay "QR" text and the card redirect both point at the mock checkout page
//       GET /api/payments/mock/checkout/<order_code> (two buttons: paid / failed).
// http: generic adapter (map it to the real gateway when one is chosen):
//   create charge  POST <PAYMENT_API_URL>/charges
//                  headers: Authorization: Bearer <PAYMENT_SECRET_KEY>, Content-Type: application/json
//                  body:    { reference: order_code, amount (THB), currency: "THB", method: "promptpay"|"card",
//                             return_url, cancel_url }
//                  answer:  { id, promptpay_qr?: string, redirect_url?: string }
//   webhook        POST /api/webhooks/payment, header x-bcq-signature = hex(HMAC-SHA256(PAYMENT_WEBHOOK_SECRET, raw body))
//                  body:    { order_code, status: "paid"|"failed", gateway_ref?, amount?, event_type? }
//   refund         POST <PAYMENT_API_URL>/refunds (same headers)
//                  body:    { charge_id: gateway_ref, reference: order_code, amount (THB), reason }
//                  answer:  { id }   (AdminFinance; any non-2xx = nothing refunded, the admin tries again)
import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { config } from '../config';
import { AppError } from './errors';
import { log } from './log';

export interface ChargeRequest {
  orderId: number;
  orderCode: string;
  amount: number;
  method: 'promptpay' | 'card';
}
export interface ChargeResult {
  gatewayRef: string | null;
  promptpayQr?: string;
  cardRedirectUrl?: string;
}
export interface WebhookEvent {
  orderCode: string;
  status: 'paid' | 'failed';
  eventType: string;
  gatewayRef: string | null;
  /** amount the gateway says was paid (checked against the order when present) */
  amount: number | null;
}

export interface RefundRequest {
  orderCode: string;
  gatewayRef: string | null;
  amount: number;
  reason: string;
}
export interface RefundResult {
  refundRef: string | null;
}

export interface PaymentProvider {
  name: 'mock' | 'http';
  createCharge(r: ChargeRequest): Promise<ChargeResult>;
  /** money back to the payer (AdminFinance refunds); throws AppError PAYMENT_GATEWAY_ERROR when it did not happen */
  refund(r: RefundRequest): Promise<RefundResult>;
  /** true when the webhook request is authentic */
  verifyWebhook(rawBody: Buffer | undefined, signature: string | undefined): boolean;
  parseWebhook(body: unknown): WebhookEvent;
}

const base = () => config().PUBLIC_BASE_URL.replace(/\/+$/, '');
export const mockCheckoutUrl = (orderCode: string) => `${base()}/api/payments/mock/checkout/${encodeURIComponent(orderCode)}`;
export const mockCheckoutPath = (orderCode: string) => `/api/payments/mock/checkout/${encodeURIComponent(orderCode)}`;
/** same-origin return path (mock checkout page: it is served by this app, so no host is needed) */
export const payReturnPath = (orderId: number, ok: boolean) => `/start/pay/${ok ? 'success' : 'failed'}?order=${orderId}`;
export const payReturnUrl = (orderId: number, ok: boolean) => `${base()}/start/pay/${ok ? 'success' : 'failed'}?order=${orderId}`;

const webhookBody = z.object({
  provider: z.string().max(40).optional(),
  order_code: z.string().min(1).max(20),
  status: z.enum(['paid', 'failed']),
  gateway_ref: z.string().max(100).nullish(),
  amount: z.coerce.number().nonnegative().nullish(),
  event_type: z.string().max(60).optional(),
});

function parseGeneric(body: unknown): WebhookEvent {
  const b = webhookBody.parse(body);
  return {
    orderCode: b.order_code,
    status: b.status,
    eventType: b.event_type ?? b.status,
    gatewayRef: b.gateway_ref ?? null,
    amount: b.amount ?? null,
  };
}

export function signPayload(secret: string, raw: Buffer | string): string {
  return createHmac('sha256', secret).update(raw).digest('hex');
}

const mockProvider: PaymentProvider = {
  name: 'mock',
  async createCharge(r) {
    // the QR holds the full address (scanned on another device); the card redirect stays on this origin, so a phone
    // on the LAN never gets sent to PUBLIC_BASE_URL=localhost
    return r.method === 'promptpay'
      ? { gatewayRef: null, promptpayQr: mockCheckoutUrl(r.orderCode) }
      : { gatewayRef: null, cardRedirectUrl: mockCheckoutPath(r.orderCode) };
  },
  // no money moves in mock mode: a made-up refund id
  async refund(r) {
    return { refundRef: `mock-refund-${r.orderCode}-${Date.now().toString(36)}` };
  },
  // mock events are unsigned; the route only accepts them outside production
  verifyWebhook: () => config().NODE_ENV !== 'production',
  parseWebhook: parseGeneric,
};

const httpProvider: PaymentProvider = {
  name: 'http',
  async createCharge(r) {
    const c = config();
    if (!c.PAYMENT_API_URL) throw new AppError('PAYMENT_GATEWAY_ERROR', 502, 'PAYMENT_API_URL is not set');
    try {
      const res = await fetch(`${c.PAYMENT_API_URL.replace(/\/+$/, '')}/charges`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.PAYMENT_SECRET_KEY}` },
        body: JSON.stringify({
          reference: r.orderCode,
          amount: r.amount,
          currency: 'THB',
          method: r.method,
          return_url: payReturnUrl(r.orderId, true),
          cancel_url: payReturnUrl(r.orderId, false),
        }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`gateway answered ${res.status}`);
      const j = (await res.json()) as { id?: string; promptpay_qr?: string; redirect_url?: string };
      return { gatewayRef: j.id ?? null, promptpayQr: j.promptpay_qr, cardRedirectUrl: j.redirect_url };
    } catch (err) {
      log.warn({ err, order: r.orderCode }, 'payment gateway create charge failed');
      throw new AppError('PAYMENT_GATEWAY_ERROR', 502, 'Payment gateway is not available');
    }
  },
  async refund(r) {
    const c = config();
    if (!c.PAYMENT_API_URL) throw new AppError('PAYMENT_GATEWAY_ERROR', 502, 'PAYMENT_API_URL is not set');
    try {
      const res = await fetch(`${c.PAYMENT_API_URL.replace(/\/+$/, '')}/refunds`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.PAYMENT_SECRET_KEY}` },
        body: JSON.stringify({ charge_id: r.gatewayRef, reference: r.orderCode, amount: r.amount, reason: r.reason }),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`gateway answered ${res.status}`);
      const j = (await res.json().catch(() => ({}))) as { id?: string };
      return { refundRef: j.id ?? null };
    } catch (err) {
      log.warn({ err, order: r.orderCode }, 'payment gateway refund failed');
      throw new AppError('PAYMENT_GATEWAY_ERROR', 502, 'Payment gateway did not accept the refund');
    }
  },
  verifyWebhook(rawBody, signature) {
    const secret = config().PAYMENT_WEBHOOK_SECRET;
    if (!secret || !rawBody || !signature) return false;
    const want = Buffer.from(signPayload(secret, rawBody), 'utf8');
    const got = Buffer.from(signature.trim().toLowerCase(), 'utf8');
    return want.length === got.length && timingSafeEqual(want, got);
  },
  parseWebhook: parseGeneric,
};

export function paymentProvider(): PaymentProvider {
  return config().PAYMENT_PROVIDER === 'http' ? httpProvider : mockProvider;
}
