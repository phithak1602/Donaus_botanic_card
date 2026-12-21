// Fixture: players + orders (Register, Payment, PaySuccess). Sample values from the designs:
// Payment "400 ฿ · ทีม 4 คน · ★★☆ กลาง", QR 9:41 left; PaySuccess code 4K7Q2M = group 2 of groups.ts
// (members ใบบัว + ข้าวหอม, 2/4 seats).
// POST /orders keeps the order in memory: PromptPay stays pending for 8 s then turns paid (dev demo),
// card is paid at once (the gateway page is skipped), invoice is "invoiced". A nickname containing "xxx"
// is refused (NICKNAME_NOT_ALLOWED). GET /orders/:id of an unknown id = the design's paid team order.
import {
  DEFAULT_SETTINGS,
  pricePerSeat,
  type CreateOrderRequest,
  type CreateOrderResponse,
  type CreateUserRequest,
  type GroupBrief,
  type Me,
  type OrderView,
} from '@bcq/shared';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

/** the design's QR shows 9:41 left of a 10-minute PromptPay QR */
const QR_AGE_MS = 19_000;
const QR_MINUTES = 10;
const PAID_AFTER_MS = 8_000;
const DESIGN_ORDER_ID = 4702;

const designGroup = (kind: 'team' | 'school'): GroupBrief => ({
  id: 2,
  join_code: '4K7Q2M',
  name: kind === 'school' ? 'โรงเรียนตัวอย่าง ก' : 'ทีมใบเตย',
  expires_at: new Date(Date.now() + 6 * 3600_000).toISOString(),
});

const designOrder = (): OrderView => ({
  id: DESIGN_ORDER_ID,
  order_code: 'BCQ-4702',
  kind: 'team',
  mode: 'medium',
  seats: 4,
  price_each: 100,
  amount: 400,
  method: 'promptpay',
  status: 'paid',
  created_at: new Date(Date.now() - 60_000).toISOString(),
  paid_at: new Date().toISOString(),
  group: designGroup('team'),
  run_id: 101,
});

const orders = new Map<number, { order: OrderView; createdMs: number }>();
let nextId = DESIGN_ORDER_ID + 1;

/** Demo mode (frontend/src/demo): the simulated gateway settles a PromptPay order now (paid / failed). */
export function setFixtureOrderStatus(id: number, status: OrderView['status']) {
  const o = orders.get(id);
  if (!o) return;
  o.order.status = status;
  if (status === 'paid') {
    o.order.paid_at = new Date().toISOString();
    o.order.run_id = 101;
    if (o.order.kind !== 'solo') o.order.group = designGroup(o.order.kind);
  }
}

export const routes: FixtureRoute[] = [
  [
    'POST',
    '/users',
    (_p, body: CreateUserRequest): { player: Me } => {
      if (/xxx/i.test(body?.nickname ?? '')) throw new ApiError('NICKNAME_NOT_ALLOWED', 422);
      return {
        player: {
          id: 21,
          nickname: body.nickname,
          age_group: body.age_group,
          locale: body.locale ?? 'th',
          prefs: {},
          phone_masked: '081-xxx-5678',
          gp_balance: 0,
          has_pin: true,
          rename_notice: false,
        },
      };
    },
  ],
  [
    'POST',
    '/orders',
    (_p, body: CreateOrderRequest): CreateOrderResponse => {
      const id = nextId++;
      const now = Date.now();
      const free = body.method === 'free';
      const paidNow = free || body.method === 'card';
      const each = free ? 0 : pricePerSeat(body.kind, 'adult', DEFAULT_SETTINGS.prices);
      const order: OrderView = {
        id,
        order_code: `BCQ-${id}`,
        kind: body.kind,
        mode: body.mode,
        seats: body.seats,
        price_each: each,
        amount: each * body.seats,
        method: body.method,
        status: body.method === 'invoice' ? 'invoiced' : paidNow ? 'paid' : 'pending',
        created_at: new Date(now - (body.method === 'promptpay' ? QR_AGE_MS : 0)).toISOString(),
        paid_at: paidNow ? new Date(now).toISOString() : null,
        group:
          body.kind === 'solo' || body.method === 'promptpay'
            ? null
            : { ...designGroup(body.kind), name: body.group_name || designGroup(body.kind).name },
        run_id: paidNow ? 101 : null,
      };
      orders.set(id, { order, createdMs: now });
      return {
        order,
        promptpay_qr:
          body.method === 'promptpay'
            ? `00020101021230570016A00000067701011201150107536000315080214BCQ${id}5303764540${String(order.amount).length}${order.amount}5802TH6304ABCD`
            : undefined,
        promptpay_expires_at:
          body.method === 'promptpay' ? new Date(now - QR_AGE_MS + QR_MINUTES * 60_000).toISOString() : undefined,
        card_redirect_url: body.method === 'card' ? `/start/pay/success?order=${id}` : undefined,
      };
    },
  ],
  [
    'GET',
    '/orders/:id',
    ({ id }): OrderView => {
      const o = orders.get(Number(id));
      if (!o) return designOrder();
      if (o.order.status === 'pending' && Date.now() - o.createdMs > PAID_AFTER_MS) {
        o.order.status = 'paid';
        o.order.paid_at = new Date().toISOString();
        o.order.run_id = 101;
        if (o.order.kind !== 'solo') o.order.group = designGroup(o.order.kind);
      }
      return o.order;
    },
  ],
];
