// Fixture: GP history, rewards, shops and the redemption QR with the design's sample values:
// Rewards.dc.html (1,940 GP = 38 ฿, stepper at 1,500 GP = 30 ฿, items wallpaper 400 / drink 1,300 / seeds 2,600 locked),
// ShopList.dc.html (4 shops with their spots, used today 14:32 −1,500 GP / 30 ฿ and 12 Nov 15:10 −2,200 GP / 44 ฿),
// RedeemQR.dc.html (30 ฿ off, 5 minutes) and GPHistory.dc.html (8 rows today 13:20 … 10:05, season end 31 Mar 2027).
// Times are built for "today" in Bangkok so the pages print "วันนี้ hh:mm" like the screenshots.
// Note: shops carry `location` (the design's "หน้าโรงเรือน 7" …) which GET /shops does not return yet.
import type {
  CreateRedemptionRequest,
  CreateRedemptionResponse,
  I18nText,
  LedgerItem,
  LedgerPage,
  OwnedWallpaper,
  RedemptionHistoryItem,
  RedemptionStatus,
  RewardsResponse,
  ShopView,
  WallpaperRedemptionRequest,
  WallpaperRedemptionResponse,
} from '@bcq/shared';
import { gpToBaht, redeemOptions } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { ApiError } from '../client';
import { billDiscountOn } from './adminShops';
import type { FixtureRoute } from './index';

/** the token RedeemQR opens in the visual test (43 chars like a real one; short code K7Q2M4XP) */
export const DESIGN_REDEEM_TOKEN = 'K7Q2M4XPdesign0sample0token0for0visual0test';

const HOUR = 3_600_000;

/** ISO UTC of hh:mm today in Bangkok. */
function bkkToday(h: number, m: number): string {
  const b = new Date(Date.now() + 7 * HOUR);
  return new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate(), h - 7, m)).toISOString();
}

/** ISO UTC of 12 Nov 15:10 Bangkok, this year (last year before 12 Nov). */
function nov12(): string {
  const y = new Date(Date.now() + 7 * HOUR).getUTCFullYear();
  const t = Date.UTC(y, 10, 12, 8, 10);
  return new Date(t <= Date.now() ? t : Date.UTC(y - 1, 10, 12, 8, 10)).toISOString();
}

const SHOP_NAMES: Record<number, I18nText> = {
  1: { th: 'ร้านกาแฟเรือนกระจก', en: 'Greenhouse Café', zh: '温室咖啡馆' },
  2: { th: 'ร้านอาหารสวน', en: 'Garden Restaurant', zh: '花园餐厅' },
  3: { th: 'ร้านของที่ระลึก', en: 'Gift shop', zh: '纪念品店' },
  4: { th: 'ร้านต้นไม้', en: 'Plant shop', zh: '植物店' },
};

const SHOPS: (ShopView & { location: I18nText })[] = [
  {
    id: 1,
    name: SHOP_NAMES[1],
    kind: 'drink',
    location: { th: 'หน้าโรงเรือน 7', en: 'In front of Greenhouse 7', zh: '7 号温室前' },
  },
  { id: 2, name: SHOP_NAMES[2], kind: 'food', location: { th: 'ลานจอดรถ', en: 'Car park', zh: '停车场' } },
  { id: 3, name: SHOP_NAMES[3], kind: 'souvenir', location: { th: 'ทางเข้า', en: 'Entrance', zh: '入口' } },
  {
    id: 4,
    name: SHOP_NAMES[4],
    kind: 'plants',
    location: { th: 'ข้างโรงเรือน 9', en: 'Next to Greenhouse 9', zh: '9 号温室旁' },
  },
];

const RATE = { gp: 100, baht: 2 };
const RULES = { min_gp: 500, step_gp: 100, max_percent_of_bill: 50, token_minutes: 5 };
const BALANCE = 1940;

function recent(): RedemptionHistoryItem[] {
  const cafe = bkkToday(14, 32);
  const plants = nov12();
  return [
    {
      token: 'R'.repeat(43),
      short_code: 'RRRRRRRR',
      kind: 'discount',
      status: 'redeemed',
      gp: 1500,
      baht: 30,
      reward: null,
      shop: { id: 1, name: SHOP_NAMES[1] },
      created_at: cafe,
      redeemed_at: cafe,
    },
    {
      token: 'S'.repeat(43),
      short_code: 'SSSSSSSS',
      kind: 'discount',
      status: 'redeemed',
      gp: 2200,
      baht: 44,
      reward: null,
      shop: { id: 4, name: SHOP_NAMES[4] },
      created_at: plants,
      redeemed_at: plants,
    },
  ];
}

const ITEMS = [
  {
    id: 1,
    name: {
      th: 'วอลเปเปอร์/สติกเกอร์การ์ด (ดิจิทัล)',
      en: 'Card wallpaper / stickers (digital)',
      zh: '卡牌壁纸/贴纸（数字）',
    },
    cost_gp: 400,
    stock: null,
    kind: 'wallpaper' as const,
    image: IMG.bg_greenhouse,
  },
  {
    id: 3,
    name: { th: 'เครื่องดื่ม 1 แก้ว หรือส่วนลด 15%', en: 'One drink or 15% off', zh: '饮料一杯或八五折' },
    cost_gp: 1300,
    stock: 150,
  },
  {
    id: 5,
    name: { th: 'ชุดเมล็ดพันธุ์ / ต้นไม้เล็ก', en: 'Seed kit / small plant', zh: '种子包/小盆栽' },
    cost_gp: 2600,
    stock: 112,
  },
];

// QRs made in this tab (POST /redemptions), by token
const made = new Map<string, RedemptionStatus>();

const wallpapers: OwnedWallpaper[] = [];
let spent = 0;

function designQr(): RedemptionStatus {
  return {
    token: DESIGN_REDEEM_TOKEN,
    short_code: DESIGN_REDEEM_TOKEN.slice(0, 8).toUpperCase(),
    status: 'issued',
    kind: 'discount',
    gp: 1500,
    baht: 30,
    reward: null,
    expires_at: new Date(Date.now() + RULES.token_minutes * 60_000).toISOString(),
    redeemed_at: null,
    shop: null,
    bill_amount: null,
  };
}

function reserved(): number {
  let n = 0;
  for (const r of made.values()) if (r.status === 'issued' && new Date(r.expires_at).getTime() > Date.now()) n += r.gp;
  return n;
}

function rewards(): RewardsResponse {
  const held = reserved();
  const balance = BALANCE - spent;
  const available = Math.max(0, balance - held);
  return {
    gp_balance: balance,
    reserved: held,
    available,
    available_baht: gpToBaht(available, RATE),
    rate: RATE,
    rules: RULES,
    options: redeemOptions(available, {
      min_gp: RULES.min_gp,
      step_gp: RULES.step_gp,
      max_bill_pct: RULES.max_percent_of_bill,
      token_minutes: RULES.token_minutes,
    }),
    discount_on: billDiscountOn(),
    items: ITEMS.map((w) => ({
      image: null,
      ...w,
      available: w.cost_gp <= available,
      shop: null,
      owned: wallpapers.some((x) => x.reward_id === w.id),
    })),
    pending: [...made.values()]
      .filter((r) => r.status === 'issued' && new Date(r.expires_at).getTime() > Date.now())
      .map((r) => ({
        token: r.token,
        short_code: r.short_code,
        kind: r.kind,
        status: r.status,
        gp: r.gp,
        baht: r.baht,
        reward: r.reward,
        shop: null,
        created_at: new Date().toISOString(),
        redeemed_at: null,
      })),
    recent: recent(),
    wallpapers: [...wallpapers],
    tree: null,
  };
}

// GPHistory.dc.html rows, newest first: [hh, mm, delta, reason, detail] (Bangkok time today)
const LEDGER: [number, number, number, LedgerItem['reason'], LedgerItem['detail']][] = [
  [13, 20, -500, 'redeem', { shop: SHOP_NAMES[1] }],
  [12, 58, 10, 'duel', null],
  [12, 41, 175, 'play', { station: 9 }],
  [12, 39, 20, 'checkin', { station: 9 }],
  [12, 10, 20, 'quiz', null],
  [11, 52, 5, 'scan', null],
  [11, 30, 50, 'explore', { plant: 'หญ้าต้น' }],
  [10, 5, 100, 'staff_adjust', { note: 'ระบบล่ม' }],
];

function ledger(filter: string | null, cursor: string | null, limit: number): LedgerPage {
  let bal = BALANCE;
  const all: LedgerItem[] = LEDGER.map(([h, m, delta, reason, detail], i) => {
    const row: LedgerItem = {
      id: 108 - i,
      delta,
      reason,
      ref: null,
      detail,
      created_at: bkkToday(h, m),
      balance_after: bal,
    };
    bal -= delta;
    return row;
  });
  const rows = all
    .filter((r) => (filter === 'in' ? r.delta > 0 : filter === 'out' ? r.delta < 0 : true))
    .filter((r) => !cursor || r.id < Number(cursor));
  const page = rows.slice(0, limit);
  return {
    items: page,
    next_cursor: rows.length > limit ? String(page[page.length - 1].id) : null,
    gp_balance: BALANCE,
    reserved: reserved(),
    expires_at: '2027-03-31T16:59:59.999Z',
  };
}

function newToken(): string {
  const abc = 'ABCDEFGHJKMNPQRSTVWXYZ0123456789';
  let s = '';
  for (let i = 0; i < 43; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

function status(token: string): RedemptionStatus {
  let r = made.get(token);
  if (!r) {
    if (token !== DESIGN_REDEEM_TOKEN) throw new ApiError('REDEEM_NOT_FOUND', 404);
    r = designQr();
    made.set(token, r);
  }
  if (r.status === 'issued' && new Date(r.expires_at).getTime() <= Date.now()) r = { ...r, status: 'expired' };
  return r;
}

export const routes: FixtureRoute[] = [
  ['GET', '/rewards', () => rewards()],
  ['GET', '/shops', () => SHOPS],
  ['GET', '/me/gp-ledger', (_p, _b, q) => ledger(q.get('filter'), q.get('cursor'), Number(q.get('limit') ?? 30))],
  [
    'POST',
    '/redemptions',
    (_p, body: CreateRedemptionRequest) => {
      const r = rewards();
      let gp: number;
      let reward: CreateRedemptionResponse['reward'] = null;
      if (body.kind === 'discount') {
        gp = body.gp;
        if (gp < RULES.min_gp) throw new ApiError('REDEEM_MIN', 400);
        if (gp % RULES.step_gp) throw new ApiError('REDEEM_STEP', 400);
      } else {
        const w = ITEMS.find((x) => x.id === body.reward_id);
        if (!w || w.kind === 'wallpaper') throw new ApiError('REWARD_NOT_FOUND', 404);
        gp = w.cost_gp;
        reward = { id: w.id, name: w.name, kind: w.kind ?? null };
      }
      if (gp > r.available) throw new ApiError('GP_NOT_ENOUGH', 409);
      const token = newToken();
      const out: CreateRedemptionResponse = {
        token,
        short_code: token.slice(0, 8),
        expires_at: new Date(Date.now() + RULES.token_minutes * 60_000).toISOString(),
        kind: body.kind,
        gp,
        baht: body.kind === 'discount' ? gpToBaht(gp, RATE) : null,
        reward,
      };
      made.set(token, { ...out, status: 'issued', redeemed_at: null, shop: null, bill_amount: null });
      return out;
    },
  ],
  [
    'POST',
    '/redemptions/wallpaper',
    (_p, body: WallpaperRedemptionRequest): WallpaperRedemptionResponse => {
      const w = ITEMS.find((x) => x.id === body.reward_id && x.kind === 'wallpaper');
      if (!w) throw new ApiError('REWARD_NOT_FOUND', 404);
      let mine = wallpapers.find((x) => x.reward_id === w.id);
      if (!mine) {
        if (w.cost_gp > rewards().available) throw new ApiError('GP_NOT_ENOUGH', 409);
        mine = {
          id: 9001,
          reward_id: w.id,
          name: w.name,
          image: IMG.bg_greenhouse,
          redeemed_at: new Date().toISOString(),
        };
        wallpapers.unshift(mine);
        spent += w.cost_gp;
      }
      return { ...mine, gp: w.cost_gp, gp_balance: BALANCE - spent };
    },
  ],
  [
    'GET',
    '/redemptions/:id/file',
    async ({ id }) => {
      if (!wallpapers.some((x) => x.id === Number(id))) throw new ApiError('REDEEM_NOT_FOUND', 404);
      return (await fetch(IMG.bg_greenhouse)).blob();
    },
  ],
  ['GET', '/redemptions/:token', ({ token }) => status(token)],
  [
    'POST',
    '/redemptions/:token/cancel',
    ({ token }) => {
      const r = status(token);
      if (r.status === 'redeemed') throw new ApiError('REDEEM_USED', 409);
      if (r.status === 'expired') throw new ApiError('REDEEM_EXPIRED', 409);
      const c: RedemptionStatus = { ...r, status: 'cancelled' };
      made.set(token, c);
      return c;
    },
  ],
];
