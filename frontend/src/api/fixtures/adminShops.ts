// Fixture: AdminShops (shops, shop staff accounts, report, reward items). Sample values from the design
// (handoff/design/screens/AdminShops.dc.html): 5 shops (the ice-cream shop paused), the café
// "ร้านกาแฟเรือนกระจก" SHOP-03 with มะลิ (หัวหน้าร้าน) and ต้นหอม (พนักงาน). The design kind "ของว่าง" of the
// ice-cream shop is not a shop kind in the schema: 'other'. Reward items = the seed rewards (database/seed.sql).
// State lives for the browser tab. A password "wrong-…" is refused like a too-short one (400 VALIDATION).
import type {
  AdminBillDiscount,
  AdminRewardCreate,
  AdminRewardPatch,
  AdminRewardRow,
  AdminShopCreate,
  AdminShopPatch,
  AdminShopRow,
  AdminShopsResponse,
  AdminShopsStats,
  AdminShopStaff,
  AdminShopStaffCreate,
  AdminShopStaffPatch,
  AdminTreeView,
  I18nText,
  ShopKind,
  ShopStaffRole,
} from '@bcq/shared';
import { defaultShopCode, shopCodeKey } from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

const CREATED = '2026-11-01T03:00:00.000Z';

let staffSeq = 100;
const acc = (shopId: number, name: string, login: string, role: ShopStaffRole = 'staff'): AdminShopStaff => ({
  id: ++staffSeq,
  shop_id: shopId,
  display_name: name,
  username: login,
  role,
  active: true,
  last_login_at: null,
  created_at: CREATED,
});

const shop = (
  id: number,
  name: [string, string, string],
  kind: ShopKind,
  location: [string, string, string] | null,
  staff: AdminShopStaff[],
  active = true,
): AdminShopRow => ({
  id,
  code: defaultShopCode(id),
  name_th: name[0],
  name_en: name[1],
  name_zh: name[2],
  kind,
  location_th: location?.[0] ?? null,
  location_en: location?.[1] ?? null,
  location_zh: location?.[2] ?? null,
  active,
  staff,
  created_at: CREATED,
});

let shops: AdminShopRow[] = [
  shop(
    3,
    ['ร้านกาแฟเรือนกระจก', 'Glasshouse Café', '玻璃房咖啡'],
    'drink',
    ['หน้าโรงเรือน 7', 'In front of Greenhouse 7', '7 号温室前'],
    [acc(3, 'มะลิ', 'mali', 'lead'), acc(3, 'ต้นหอม', 'tonhom')],
  ),
  shop(
    4,
    ['ร้านอาหารสวน', 'Garden Restaurant', '花园餐厅'],
    'food',
    ['ลานจอดรถ', 'Car park', '停车场'],
    [
      acc(4, 'บัวขาว', 'buakhao', 'lead'),
      acc(4, 'แก้ว', 'kaew'),
      acc(4, 'น้ำผึ้ง', 'namphueng'),
      acc(4, 'ใบเตย', 'baitoey'),
    ],
  ),
  shop(
    5,
    ['ร้านของที่ระลึก', 'Souvenir Shop', '纪念品店'],
    'souvenir',
    ['ทางเข้า', 'Entrance', '入口'],
    [acc(5, 'ดาวเรือง', 'daoruang', 'lead'), acc(5, 'พิกุล', 'pikun')],
  ),
  shop(
    6,
    ['ร้านต้นไม้', 'Plant Shop', '植物店'],
    'plants',
    ['ข้างโรงเรือน 9', 'Next to Greenhouse 9', '9 号温室旁'],
    [acc(6, 'ลำดวน', 'lamduan', 'lead')],
  ),
  shop(7, ['ร้านไอศกรีม', 'Ice Cream Shop', '冰淇淋店'], 'other', null, [acc(7, 'ชบา', 'chaba', 'lead')], false),
];

let billDiscount: AdminBillDiscount = { enabled: true };
export const billDiscountOn = () => billDiscount.enabled;

let tree: AdminTreeView = {
  enabled: true,
  open_claim: true,
  start_date: '2026-12-20',
  today: { quota: 20, given: 3, live: 0, left: 17, price_gp: 9000 },
  given_total: 3,
  total: 100,
  pickup: { th: 'ศาลาข้างโรงเรือน 2', en: 'Pavilion by Greenhouse 2', zh: '2 号温室旁凉亭' },
};

let rewards: AdminRewardRow[] = [
  [
    'วอลเปเปอร์/สติกเกอร์การ์ด (ดิจิทัล)',
    'Card wallpaper / stickers (digital)',
    '卡牌壁纸/贴纸（数字）',
    400,
    null,
    'wallpaper',
    0,
  ],
  [
    'ส่วนลด 10% ร้านของที่ระลึก/ร้านต้นไม้',
    '10% off at the souvenir or plant shop',
    '纪念品店/植物店九折',
    800,
    200,
    'discount',
    14,
  ],
  ['เครื่องดื่ม 1 แก้ว หรือส่วนลด 15%', 'One drink or 15% off', '饮料一杯或八五折', 1300, 150, 'drink', 31],
  ['พิมพ์การ์ดจริง 1 ใบ หรือเข็มกลัด', 'One printed card or a pin', '实体卡一张或徽章', 1900, 300, 'card', 9],
  ['ชุดเมล็ดพันธุ์ / ต้นไม้เล็ก', 'Seed kit / small plant', '种子包/小盆栽', 2600, 112, 'seeds', 4],
  ['สิทธิ์ลุ้นรางวัลใหญ่ประจำงาน', 'Entry to the grand prize draw', '大奖抽奖资格', 3200, null, 'gift', 2],
].map(([th, en, zh, cost, stock, kind, redeemed], i) => ({
  id: i + 1,
  name_th: th as string,
  name_en: en as string,
  name_zh: zh as string,
  cost_gp: cost as number,
  stock: stock as number | null,
  kind: kind as AdminRewardRow['kind'],
  image: i === 0 ? IMG.bg_greenhouse : null,
  has_file: i === 0,
  active: true,
  sort_order: i + 1,
  redeemed: redeemed as number,
}));

const findShop = (id: string) => {
  const s = shops.find((x) => x.id === Number(id));
  if (!s) throw new ApiError('SHOP_NOT_FOUND', 404);
  return s;
};
const findStaff = (id: string) => {
  for (const s of shops) {
    const a = s.staff.find((x) => x.id === Number(id));
    if (a) return a;
  }
  throw new ApiError('SHOP_STAFF_NOT_FOUND', 404);
};
const codeFree = (code: string, self: number | null) => {
  if (!/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(code)) throw new ApiError('VALIDATION', 400);
  if (shops.some((s) => s.id !== self && shopCodeKey(s.code) === shopCodeKey(code)))
    throw new ApiError('SHOP_CODE_TAKEN', 409);
};
const clean = (v: string | null | undefined) => (v == null || v.trim() === '' ? null : v.trim());
const newPassword = () => 'Ka7mPq3xRt';

function applyShop(s: AdminShopRow, b: AdminShopPatch) {
  if (b.code !== undefined) {
    const code = b.code.trim().toUpperCase();
    codeFree(code, s.id);
    s.code = code;
  }
  if (b.name_th !== undefined) {
    if (!b.name_th.trim()) throw new ApiError('VALIDATION', 400);
    s.name_th = b.name_th.trim();
  }
  for (const k of ['name_en', 'name_zh', 'location_th', 'location_en', 'location_zh'] as const)
    if (b[k] !== undefined) s[k] = clean(b[k]);
  if (b.kind) s.kind = b.kind;
  if (b.active !== undefined) s.active = b.active;
}

const DAY = 86_400_000;
const PER_DAY = [120, 80, 150, 90, 210, 260, 70];

function shopStats(query: URLSearchParams): AdminShopsStats {
  const to = query.get('to') ?? '2026-12-21';
  const from = query.get('from') ?? '2026-12-15';
  const days: AdminShopsStats['discount']['days'] = [];
  for (let t = Date.parse(to), i = 0; t >= Date.parse(from); t -= DAY, i++) {
    const baht = PER_DAY[(PER_DAY.length * 60 - 1 - i) % PER_DAY.length];
    days.unshift({ date: new Date(t).toISOString().slice(0, 10), baht, count: Math.round(baht / 40) });
  }
  const sum = (key: 'baht' | 'count') => days.reduce((n, d) => n + d[key], 0);
  const [cafe, other] = shops;
  const items = [9, 6, 4, 3, 2, 1]
    .map((count, i) => ({ count, w: rewards[i] }))
    .filter((x) => x.w)
    .map(({ count, w }) => ({ id: w.id, name_th: w.name_th, count }));
  return {
    from,
    to,
    season_start: '2026-12-01',
    discount: { total_baht: sum('baht'), count: sum('count'), days },
    shops: [
      { id: cafe.id, count: 17, discount_baht: 690 },
      { id: other.id, count: 7, discount_baht: 290 },
    ],
    rewards: { total: items.reduce((n, x) => n + x.count, 0), items },
  };
}

const findReward = (id: string) => {
  const w = rewards.find((x) => x.id === Number(id));
  if (!w) throw new ApiError('REWARD_NOT_FOUND', 404);
  return w;
};
const needsFile = (w: Pick<AdminRewardRow, 'kind' | 'active' | 'has_file'>) => {
  if (w.kind === 'wallpaper' && w.active && !w.has_file) throw new ApiError('REWARD_FILE_MISSING', 409);
};

export const routes: FixtureRoute[] = [
  ['GET', '/admin/shops', (): AdminShopsResponse => ({ shops: shops.map((s) => ({ ...s })) })],
  ['GET', '/admin/shops/stats', (_p, _b, query) => shopStats(query)],
  [
    'POST',
    '/admin/shops',
    (_p, b: AdminShopCreate) => {
      const id = Math.max(...shops.map((s) => s.id)) + 1;
      const s = shop(id, [b.name_th, '', ''], b.kind, null, []);
      s.name_en = null;
      s.name_zh = null;
      applyShop(s, { ...b, code: b.code || defaultShopCode(id) });
      shops = [...shops, s];
      return s;
    },
  ],
  [
    'PATCH',
    '/admin/shops/:id',
    (p, b: AdminShopPatch) => {
      const s = findShop(p.id);
      applyShop(s, b);
      return s;
    },
  ],
  [
    'POST',
    '/admin/shops/:id/staff',
    (p, b: AdminShopStaffCreate) => {
      const s = findShop(p.id);
      if (!b.display_name?.trim() || !/^[A-Za-z0-9._-]{3,60}$/.test(b.username ?? ''))
        throw new ApiError('VALIDATION', 400);
      if (b.password != null && (b.password.length < 8 || b.password.startsWith('wrong')))
        throw new ApiError('VALIDATION', 400);
      if (shops.some((x) => x.staff.some((a) => a.username.toLowerCase() === b.username.toLowerCase())))
        throw new ApiError('LOGIN_TAKEN', 409);
      const a = acc(s.id, b.display_name.trim(), b.username, b.role ?? 'staff');
      s.staff = [...s.staff, a];
      return { staff: a, password: b.password ?? newPassword() };
    },
  ],
  [
    'PATCH',
    '/admin/shop-staff/:id',
    (p, b: AdminShopStaffPatch) => {
      const a = findStaff(p.id);
      if (b.display_name !== undefined) {
        if (!b.display_name.trim()) throw new ApiError('VALIDATION', 400);
        a.display_name = b.display_name.trim();
      }
      if (b.role) a.role = b.role;
      if (b.active !== undefined) a.active = b.active;
      return a;
    },
  ],
  [
    'POST',
    '/admin/shop-staff/:id/password',
    (p, b: { password?: string }) => {
      findStaff(p.id);
      if (b?.password != null && b.password.length < 8) throw new ApiError('VALIDATION', 400);
      return { password: b?.password ?? newPassword() };
    },
  ],
  ['GET', '/admin/bill-discount', (): AdminBillDiscount => ({ ...billDiscount })],
  [
    'PUT',
    '/admin/bill-discount',
    (_p, b: AdminBillDiscount): AdminBillDiscount => {
      if (typeof b?.enabled !== 'boolean') throw new ApiError('VALIDATION', 400);
      billDiscount = { enabled: b.enabled };
      return { ...billDiscount };
    },
  ],
  ['GET', '/admin/tree', (): AdminTreeView => ({ ...tree })],
  [
    'PUT',
    '/admin/tree',
    (_p, b: { enabled: boolean; pickup: I18nText }): AdminTreeView => {
      if (typeof b?.enabled !== 'boolean' || (b.enabled && !b.pickup?.th?.trim()))
        throw new ApiError('VALIDATION', 400);
      tree = { ...tree, enabled: b.enabled, pickup: { ...b.pickup } };
      return { ...tree };
    },
  ],
  ['GET', '/admin/rewards', () => rewards],
  [
    'POST',
    '/admin/rewards',
    (_p, b: AdminRewardCreate) => {
      if (!b.name_th?.trim() || !(b.cost_gp >= 1)) throw new ApiError('VALIDATION', 400);
      const w: AdminRewardRow = {
        id: Math.max(0, ...rewards.map((x) => x.id)) + 1,
        name_th: b.name_th.trim(),
        name_en: clean(b.name_en),
        name_zh: clean(b.name_zh),
        cost_gp: b.cost_gp,
        stock: b.stock ?? null,
        kind: b.kind ?? null,
        image: null,
        has_file: false,
        active: b.active ?? b.kind !== 'wallpaper',
        sort_order: b.sort_order ?? rewards.length + 1,
        redeemed: 0,
      };
      needsFile(w);
      rewards = [...rewards, w];
      return { ...w };
    },
  ],
  [
    'PATCH',
    '/admin/rewards/:id',
    (p, b: AdminRewardPatch) => {
      const w = findReward(p.id);
      if (b.cost_gp !== undefined && !(b.cost_gp >= 1)) throw new ApiError('VALIDATION', 400);
      if (b.active || b.kind) needsFile({ ...w, active: b.active ?? w.active, kind: b.kind ?? w.kind });
      Object.assign(w, b, {
        name_en: b.name_en !== undefined ? clean(b.name_en) : w.name_en,
        name_zh: b.name_zh !== undefined ? clean(b.name_zh) : w.name_zh,
      });
      return { ...w };
    },
  ],
  [
    'POST',
    '/admin/rewards/:id/image',
    (p) => {
      const w = findReward(p.id);
      w.image = IMG.coin;
      return { ...w };
    },
  ],
  [
    'DELETE',
    '/admin/rewards/:id/image',
    (p) => {
      const w = findReward(p.id);
      w.image = null;
      return { ...w };
    },
  ],
  [
    'POST',
    '/admin/rewards/:id/file',
    (p) => {
      const w = findReward(p.id);
      Object.assign(w, { image: IMG.bg_greenhouse, has_file: true, kind: 'wallpaper' });
      return { ...w };
    },
  ],
  [
    'DELETE',
    '/admin/rewards/:id',
    (p) => {
      const w = findReward(p.id);
      rewards = rewards.filter((x) => x !== w);
      return { ok: true };
    },
  ],
];
