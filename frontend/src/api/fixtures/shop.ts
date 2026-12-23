// Fixture: shop app (ShopLogin, ShopScan, ShopConfirm, ShopError, ShopHistory). Sample values from the designs:
// shop "ร้านกาแฟเรือนกระจก" (code SHOP-03 → shop id 3), staff "มะลิ" (login mali), customer "นักสำรวจใบไม้" with a
// 1,500 GP QR (ลดได้สูงสุด 30 บาท, ใช้ได้อีก 4:12), history of 4 ธ.ค. (2026-12-04): 23 รายการ · ลด 690 บาท and the 7
// rows the design shows (the totals are the design's, the other 16 rows are not drawn in it).
// Codes (short code or token): DEMO1500 = the design QR · ITEM1300 = a drink reward (kind item) ·
// EXP1RED0 = expired (ShopError design) · USED0000 = used · CANCEL00 = cancelled · anything else = not found.
// Login: any password except "wrong" (401 LOGIN_FAILED) or "limit" (429). State lives for the browser tab.
import type { ShopConfirmResponse, ShopHistoryResponse, ShopHistoryRow, ShopMe, ShopRedemptionView } from '@bcq/shared';
import { bahtToGp } from '@bcq/shared';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

const shop = { id: 3, name: { th: 'ร้านกาแฟเรือนกระจก', en: 'Glasshouse Café' }, kind: 'drink' as const };
const me: ShopMe = { id: 1, username: 'mali', display_name: 'มะลิ', shop, code: 'SHOP-03' };
let signedIn = true;
const redeemed = new Set<string>();

const DAY = '2026-12-04';
/** Bangkok "HH:MM" on DAY → ISO UTC */
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.UTC(2026, 11, 4, h - 7, m)).toISOString();
};

const row = (
  time: string,
  nickname: string,
  bill: number,
  gp: number,
  disc: number,
  staff: string,
  code: string,
): ShopHistoryRow => ({
  code,
  redeemed_at: at(time),
  nickname,
  kind: 'discount',
  bill_amount: bill,
  gp_used: gp,
  discount_baht: disc,
  reward_name: null,
  staff_name: staff,
});

const ROWS: ShopHistoryRow[] = [
  row('14:32', 'นักสำรวจใบไม้', 185, 1500, 30, 'มะลิ', '7F3K9Q2M'),
  row('14:18', 'ต้นกล้าจอมซ่า', 240, 2200, 44, 'มะลิ', 'K2M8PX4D'),
  row('13:55', 'ครอบครัวรักต้นไม้', 90, 1000, 20, 'ต้นหอม', 'R6TW3N9B'),
  row('13:40', 'ฟ้าใส', 120, 1500, 30, 'ต้นหอม', 'H4JC7V2S'),
  row('13:12', 'มะปราง', 60, 1500, 30, 'มะลิ', 'Q9XE5G1A'),
  row('12:58', 'ภูผา', 310, 3000, 60, 'มะลิ', 'B3ZY8K6F'),
  row('12:30', 'ใบเตย', 75, 500, 10, 'ต้นหอม', 'M5PR2T7W'),
];

function history(date: string | null): ShopHistoryResponse {
  const day = date || DAY;
  const rows = day === DAY ? ROWS : [];
  return {
    date: day,
    shop,
    rows,
    totals:
      day === DAY
        ? { count: 23, gp_used: 34500, discount_baht: 690, bill_amount: 3120, items: 0 }
        : { count: 0, gp_used: 0, discount_baht: 0, bill_amount: 0, items: 0 },
  };
}

const RATE = { gp: 100, baht: 2 };
const expires = (s: number) => new Date(Date.now() + s * 1000).toISOString();

const QR: Record<string, () => ShopRedemptionView> = {
  DEMO1500: () => ({
    token: 'DEMO1500aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    short_code: 'DEMO1500',
    kind: 'discount',
    status: 'issued',
    nickname: 'นักสำรวจใบไม้',
    gp: 1500,
    max_baht: 30,
    min_bill_for_full: 60,
    min_gp: 500,
    max_percent_of_bill: 50,
    rate: RATE,
    reward: null,
    expires_at: expires(252),
    seconds_left: 252,
  }),
  ITEM1300: () => ({
    token: 'ITEM1300aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    short_code: 'ITEM1300',
    kind: 'item',
    status: 'issued',
    nickname: 'ต้นกล้าจอมซ่า',
    gp: 1300,
    max_baht: null,
    min_bill_for_full: null,
    min_gp: null,
    max_percent_of_bill: 50,
    rate: RATE,
    reward: { id: 3, name: { th: 'เครื่องดื่ม 1 แก้ว', en: 'A drink' }, stock: 12, kind: 'drink' },
    expires_at: expires(180),
    seconds_left: 180,
  }),
};

function lookup(input: string): ShopRedemptionView {
  if (!signedIn) throw new ApiError('NO_SESSION', 401);
  const code = input.replace(/[\s-]/g, '').toUpperCase().slice(0, 8);
  if (code === 'EXP1RED0') throw new ApiError('REDEEM_EXPIRED', 410);
  if (code === 'USED0000') throw new ApiError('REDEEM_USED', 409);
  if (code === 'CANCEL00') throw new ApiError('REDEEM_CANCELLED', 409);
  const make = QR[code];
  if (!make) throw new ApiError('REDEEM_NOT_FOUND', 404);
  if (redeemed.has(code)) throw new ApiError('REDEEM_USED', 409);
  return make();
}

function session() {
  if (!signedIn) throw new ApiError('NO_SESSION', 401);
}

export const routes: FixtureRoute[] = [
  [
    'GET',
    '/shop/me',
    () => {
      session();
      return me;
    },
  ],
  [
    'POST',
    '/shop/auth/login',
    (_p, body: { username?: string; password?: string }) => {
      if (!body?.username || !body?.password) throw new ApiError('VALIDATION', 400);
      if (body.password === 'limit') throw new ApiError('RATE_LIMITED', 429);
      if (body.password === 'wrong') throw new ApiError('LOGIN_FAILED', 401);
      signedIn = true;
      return me;
    },
  ],
  [
    'POST',
    '/shop/auth/logout',
    () => {
      signedIn = false;
      return { ok: true };
    },
  ],
  ['GET', '/shop/redemptions/:token', ({ token }) => lookup(token)],
  [
    'POST',
    '/shop/redemptions/:token/confirm',
    ({ token }, body: { bill_amount?: number; discount_baht?: number }): ShopConfirmResponse => {
      const v = lookup(token);
      const now = new Date().toISOString();
      redeemed.add(v.short_code);
      if (v.kind === 'item')
        return {
          token: v.token,
          status: 'redeemed',
          kind: 'item',
          nickname: v.nickname,
          gp_used: v.gp,
          gp_returned: 0,
          discount_baht: null,
          bill_amount: null,
          pay_amount: null,
          reward: v.reward && { id: v.reward.id, name: v.reward.name },
          redeemed_at: now,
        };
      const bill = Number(body?.bill_amount);
      if (!(bill > 0)) throw new ApiError('VALIDATION', 400);
      const baht = body?.discount_baht ?? v.max_baht!;
      if (baht * 100 > bill * v.max_percent_of_bill) {
        redeemed.delete(v.short_code);
        throw new ApiError('REDEEM_OVER_BILL', 400, undefined, {
          max_baht: Math.min(v.max_baht!, Math.floor((bill * v.max_percent_of_bill) / 100)),
        });
      }
      const gp = bahtToGp(baht, v.rate);
      if (gp < 500) {
        redeemed.delete(v.short_code);
        throw new ApiError('REDEEM_MIN', 400, undefined, { min_gp: 500, min_baht: 10 });
      }
      return {
        token: v.token,
        status: 'redeemed',
        kind: 'discount',
        nickname: v.nickname,
        gp_used: gp,
        gp_returned: v.gp - gp,
        discount_baht: baht,
        bill_amount: bill,
        pay_amount: Math.round((bill - baht) * 100) / 100,
        reward: null,
        redeemed_at: now,
      };
    },
  ],
  [
    'GET',
    '/shop/history',
    (_p, _b, query) => {
      session();
      return history(query.get('date'));
    },
  ],
];
