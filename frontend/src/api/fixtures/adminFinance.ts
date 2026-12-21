// Fixture: AdminDashboard / AdminFinance / AdminSettings (+ AdminQRPrint "printed"). Sample values of the designs
// (handoff/design/screens/AdminDashboard|AdminFinance|AdminSettings.dc.html): day 4 ธ.ค. 2569 (2026-12-04), 412
// players, stations 1–10 with 12/8/21/9/6/14/31/18/11/24 players (7 busy, 10 camera trouble), the 4 shops, the 6 orders
// of the finance table, player "นักสำรวจใบไม้" (08X-XXX-4521, 3 runs, 1,860 GP), the settings page values.
// Refunds / GP changes / settings edits change this state for the browser tab.
import {
  DEFAULT_SETTINGS,
  type AdminDashboard,
  type AdminOrderDetail,
  type AdminOrderRow,
  type AdminPlayerDetail,
  type AdminRefundRow,
  type AdminReportedName,
  type AdminSettingsHistoryRow,
  type AdminSettingsResponse,
  type AdminTodayPlayer,
  type AdminTodayStatus,
  type FinanceSummary,
  type OrderStatus,
  type PayMethod,
} from '@bcq/shared';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

const TODAY = '2026-12-04';
/** Bangkok wall time of TODAY → ISO UTC */
const at = (hhmm: string, day = TODAY) => {
  const [h, m] = hhmm.split(':').map(Number);
  const [y, mo, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h - 7, m)).toISOString();
};

// ── dashboard ──

const NAMES = ['พืชกินแมลง', 'ไม้ใบ', 'พื้นบ้าน', 'สมุนไพร', 'สับปะรดสี', 'บัว', 'ทนแล้ง', 'ป่าดิบชื้น', 'กล้วยไม้', 'ไม้น้ำและผีเสื้อ'];
const GAMES = [
  'pitcher',
  'leafseeker',
  'cottoncatch',
  'folkswipe',
  'pipes',
  'lotuspuzzle',
  'rootmaze',
  'rainforest_ar',
  'pollinator',
  'butterfly_ar',
] as const;
const NOW = [12, 8, 21, 9, 6, 14, 31, 18, 11, 24];

const TODAY_NAMES = [
  'ฟ้าใส',
  'ต้นกล้า',
  'มะปราง',
  'ใบเตย',
  'ข้าวหอม',
  'น้ำผึ้ง',
  'ลูกพีช',
  'กล้วยไม้',
  'ภูผา',
  'ดาวเรือง',
  'ปลายฟ้า',
  'ชมพู่',
];
const todayPlayers = (): AdminTodayPlayer[] =>
  Array.from({ length: 46 }, (_, i) => {
    const status: AdminTodayStatus = i % 5 === 3 ? 'stopped' : i < 10 ? 'playing' : 'completed';
    const stations = status === 'completed' ? 10 : status === 'playing' ? 2 + (i % 7) : 1 + (i % 5);
    return {
      run_id: 500 - i,
      nickname: TODAY_NAMES[i % TODAY_NAMES.length],
      group_name: i % 4 === 1 ? `ทีม${['ใบไม้', 'ผีเสื้อ', 'กล้วยไม้'][i % 3]}` : null,
      started_at: at(
        `${String(14 - Math.floor(i / 9)).padStart(2, '0')}:${String((59 - i * 7 + 420) % 60).padStart(2, '0')}`,
      ),
      stations,
      score: stations * 350 + (i % 9) * 10,
      status,
    };
  });

const dashboard = (): AdminDashboard => ({
  date: TODAY,
  generated_at: at('14:35'),
  players: { total: 412, solo: 168, team: 132, school: 112 },
  sales: { amount: 38_400, refunded: 240, net: 38_160, orders: 214, seats: 412 },
  discounts: { baht: 6_940, gp: 347_000, count: 130 },
  completion: { runs: 412, completed: 260, pct: 63, avg_minutes: 82 },
  stations: NAMES.map((name, i) => {
    const id = i + 1;
    const plays = Math.round(NOW[i] * 2.5);
    const camera = id === 10;
    return {
      id,
      name,
      game: GAMES[i],
      active: true,
      closed_reason: null,
      force_fallback: !!stationForced[id],
      now: NOW[i],
      checkins_today: NOW[i] * 4,
      plays_today: plays,
      fallback_plays_today: camera ? Math.round(plays / 5) : 0,
      status: stationForced[id] ? 'forced' : camera ? 'camera' : NOW[i] >= 25 ? 'busy' : 'ok',
    };
  }),
  busy_players: 25,
  bar_max_players: 40,
  alerts: {
    camera: stationForced[10]
      ? []
      : [{ station_id: 10, name: 'ไม้น้ำและผีเสื้อ', plays_today: 60, fallback_plays_today: 12, pct: 20 }],
    review_plays: 3,
    reported_names: 1,
    refund_candidates: 2,
    pending_orders: 3,
  },
  today: {
    started: 412,
    playing: 96,
    completed: 260,
    stopped: 56,
    score_total: 932_360,
    reviews: 168,
    avg_stars: 4.6,
  },
  hourly: [
    { hour: 9, n: 20 },
    { hour: 10, n: 96 },
    { hour: 11, n: 88 },
    { hour: 12, n: 45 },
    { hour: 13, n: 52 },
    { hour: 14, n: 64 },
    { hour: 15, n: 35 },
    { hour: 16, n: 12 },
  ],
  shops: [
    {
      id: 1,
      name: 'ร้านกาแฟเรือนกระจก',
      kind: 'drink',
      active: true,
      staff: 3,
      count: 23,
      discount_baht: 690,
      gp: 34_500,
    },
    { id: 2, name: 'ร้านอาหารริมสวน', kind: 'food', active: true, staff: 4, count: 41, discount_baht: 1_820, gp: 91_000 },
    {
      id: 3,
      name: 'ร้านของที่ระลึก',
      kind: 'souvenir',
      active: true,
      staff: 2,
      count: 37,
      discount_baht: 2_960,
      gp: 148_000,
    },
    {
      id: 4,
      name: 'ร้านต้นไม้และเมล็ดพันธุ์',
      kind: 'plants',
      active: true,
      staff: 2,
      count: 29,
      discount_baht: 1_470,
      gp: 73_500,
    },
  ],
});
/** forced fallback per station (PATCH /admin/stations/:id lives in fixtures/admin.ts; the dashboard sample has none) */
const stationForced: Record<number, boolean> = {};

// ── finance ──

type Seed = [
  time: string,
  buyer: string,
  kind: AdminOrderRow['kind'],
  age: AdminOrderRow['age_price'],
  seats: number,
  each: number,
  method: PayMethod,
  status: OrderStatus,
  group?: string,
];
const SEED: Seed[] = [
  ['14:41', 'ฟ้าใส', 'team', 'group', 6, 100, 'promptpay', 'paid', 'ทีมฟ้าใส'],
  ['14:38', 'นักสำรวจใบไม้', 'solo', 'adult', 1, 120, 'card', 'paid'],
  ['14:30', 'ครูสมศรี', 'school', 'group', 40, 60, 'invoice', 'invoiced', 'โรงเรียนตัวอย่าง ก'],
  ['14:22', 'ต้นกล้าจอมซ่า', 'solo', 'child', 1, 80, 'promptpay', 'paid'],
  ['13:58', 'มะปราง', 'solo', 'adult', 1, 120, 'card', 'refunded'],
  ['13:47', 'ภูผา', 'team', 'group', 4, 100, 'promptpay', 'paid', 'ทีมภูผา'],
];

const orders: AdminOrderDetail[] = SEED.map(([time, buyer, kind, age, seats, each, method, status, group], i) => {
  const id = 1046 - i;
  const amount = seats * each;
  const members = kind === 'team' ? Math.max(1, seats - 2) : kind === 'school' ? 32 : 1;
  return {
    id,
    order_code: `BCQ-261204-${String(7000 + id).slice(-4)}`,
    created_at: at(time),
    paid_at: status === 'paid' || status === 'refunded' ? at(time) : null,
    buyer: { id: 200 + i, nickname: buyer, phone_masked: `08x-xxx-${String(4521 + i * 1111).slice(-4)}` },
    group_name: group ?? null,
    kind,
    age_price: age,
    mode: 'medium',
    seats,
    price_each: each,
    amount,
    refunded_amount: status === 'refunded' ? amount : 0,
    method,
    status,
    can_refund_full: status === 'paid' && i !== 0,
    refundable_seats: status === 'paid' && kind !== 'solo' ? seats - members : 0,
    invoice_due: status === 'invoiced' ? '2026-12-11' : null,
    invoice_overdue: false,
    invoice:
      method === 'invoice'
        ? { org: group, tax_id: '0994000123456', email: 'school@example.org', due_date: '2026-12-11' }
        : null,
    gateway_ref: method === 'invoice' ? null : `ch_${id}`,
    group: kind === 'solo' ? null : { id: 80 + i, join_code: '4K7Q2M', seats, members, expires_at: at('16:30') },
    runs: [
      {
        id: 5000 + i,
        user_id: 200 + i,
        nickname: buyer,
        status: status === 'refunded' ? 'refunded' : 'active',
        is_buyer: true,
        stations_checked_in: i === 0 ? 3 : 0,
      },
    ],
    refunds: [],
    events: [
      {
        type: status === 'invoiced' ? 'invoiced' : 'paid',
        provider: method === 'invoice' ? 'invoice' : 'mock',
        at: at(time),
      },
    ],
  };
});

const refunds: AdminRefundRow[] = [
  {
    id: 2,
    order_id: 1042,
    order_code: orders[4].order_code,
    buyer_nickname: 'มะปราง',
    kind: 'full',
    seats: 1,
    amount: 120,
    reason: 'ยังไม่เช็กอิน ลูกค้าขอยกเลิก',
    outage: false,
    gp_reversed: 0,
    provider: 'mock',
    refund_ref: 'rf_1042',
    staff_name: 'สมหญิง ใจดี',
    created_at: at('14:05'),
  },
  {
    id: 1,
    order_id: 1001,
    order_code: 'BCQ-261204-8001',
    buyer_nickname: 'ใบเตย',
    kind: 'seats',
    seats: 1,
    amount: 100,
    reason: 'มาไม่ครบ 1 คน',
    outage: false,
    gp_reversed: 0,
    provider: 'mock',
    refund_ref: 'rf_1001',
    staff_name: 'สมหญิง ใจดี',
    created_at: at('11:20'),
  },
];
orders[4].refunds = [refunds[0]];

const summary = (): FinanceSummary => ({
  from: TODAY,
  to: TODAY,
  sales: { amount: 38_640, orders: 201, seats: 342 },
  refunds: { count: refunds.length, amount: refunds.reduce((a, r) => a + r.amount, 0) },
  discounts: { baht: 4_180, gp: 209_000, count: 88 },
  awaiting: { count: 3, amount: 2_640, methods: ['promptpay'], overdue_invoices: 0 },
});

const row = (o: AdminOrderDetail): AdminOrderRow => {
  const { invoice: _i, gateway_ref: _g, group: _gr, runs: _r, refunds: _f, events: _e, ...r } = o;
  return r;
};
const findOrder = (id: string) => {
  const o = orders.find((x) => x.id === Number(id));
  if (!o) throw new ApiError('ORDER_NOT_FOUND', 404);
  return o;
};

// ── players ──

const players: AdminPlayerDetail[] = [
  {
    id: 201,
    nickname: 'นักสำรวจใบไม้',
    nickname_status: 'ok',
    phone_masked: '08x-xxx-4521',
    age_group: 'adult',
    created_at: '2026-10-02T03:10:00.000Z',
    runs: 3,
    gp: 1_860,
    deleted: false,
    ledger: [
      { id: 9, delta: 125, reason: 'play', note: null, staff_name: null, created_at: at('14:20') },
      { id: 8, delta: 20, reason: 'checkin', note: null, staff_name: null, created_at: at('14:12') },
    ],
    orders: [row(orders[1])],
  },
  {
    id: 202,
    nickname: 'ใบไม้สีทอง',
    nickname_status: 'ok',
    phone_masked: '09x-xxx-1180',
    age_group: 'under15',
    created_at: '2026-11-20T02:00:00.000Z',
    runs: 1,
    gp: 640,
    deleted: false,
    ledger: [],
    orders: [],
  },
];
const findPlayer = (id: string) => {
  const p = players.find((x) => x.id === Number(id));
  if (!p) throw new ApiError('PLAYER_NOT_FOUND', 404);
  return p;
};
const strip = (p: AdminPlayerDetail) => {
  const { deleted: _d, ledger: _l, orders: _o, ...r } = p;
  return r;
};

const reported: AdminReportedName[] = [
  { kind: 'user', id: 13, name: 'ชื่อไม่สุภาพ', reports: 2, reason: 'คำไม่สุภาพ', first_at: at('13:10') },
];

// ── settings ──

const values: Record<string, unknown> = structuredClone({
  ...(DEFAULT_SETTINGS as unknown as Record<string, unknown>),
  languages: { ...DEFAULT_SETTINGS.languages, auto_detect: true },
  rank_prizes: [
    { board: 'daily', ranks: '1', gp: 300, item: 'ของที่ระลึกสวน', stock: 12 },
    { board: 'daily', ranks: '2-3', gp: 150, stock: null },
    { board: 'season', ranks: '1', gp: 2000, item: 'บัตรเข้าสวนครอบครัว', stock: 1 },
    { board: 'season', ranks: '2-10', gp: 800, item: 'การ์ดพิเศษฤดูกาล', stock: 9 },
  ],
  admin: {
    busy_players: 25,
    bar_max_players: 40,
    camera_issue_pct: 20,
    camera_issue_min_plays: 5,
    gp_adjust_max: 5000,
    avg_step_min_plays: 20,
    avg_step_days: 30,
  },
  payment: { promptpay_qr_minutes: 10, card_pending_minutes: 30 },
  // migration 004 values (placeholders: the legal team / finance still have to supply them)
  legal_docs: {
    terms: {
      version: '0.0-placeholder',
      effective_date: '2026-12-01',
      placeholder: true,
      title: { th: 'ข้อตกลงการใช้งาน', en: 'Terms of use', zh: '使用条款' },
      body: {
        th: '[ข้อความตัวอย่าง] รอข้อความจากฝ่ายกฎหมาย',
        en: '[Placeholder] Waiting for the text from the legal team',
        zh: '[占位文本] 等待法务部门提供文本',
      },
    },
    privacy: {
      version: '0.0-placeholder',
      effective_date: '2026-12-01',
      placeholder: true,
      title: { th: 'นโยบายความเป็นส่วนตัว (PDPA)', en: 'Privacy notice (PDPA)', zh: '隐私声明（PDPA）' },
      body: {
        th: '[ข้อความตัวอย่าง] รอข้อความจากฝ่ายกฎหมาย',
        en: '[Placeholder] Waiting for the text from the legal team',
        zh: '[占位文本] 等待法务部门提供文本',
      },
    },
  },
  receipt: {
    issuer_name: 'องค์การสวนพฤกษศาสตร์',
    issuer_address: '',
    issuer_tax_id: '',
    vat_registered: false,
    vat_rate_pct: 7,
    footer_note: '',
    placeholder: true,
  },
});
const PAGE = [
  'prices',
  'languages',
  'gp_rate',
  'redeem',
  'gp_sources',
  'rank_prizes',
  'atk_table',
  'admin',
  'payment',
  'legal_docs',
  'receipt',
];
const meta = () =>
  Object.keys(values)
    .sort()
    .map((key) => ({
      key,
      note: null,
      updated_at: at('09:00', '2026-12-01'),
      updated_by: 'สมหญิง ใจดี',
      editable: PAGE.includes(key),
    }));
const history: AdminSettingsHistoryRow[] = [
  {
    id: 1,
    key: 'prices',
    old_value: { solo_adult: 100, solo_child: 80, team: 100, school: 60 },
    new_value: { solo_adult: 120, solo_child: 80, team: 100, school: 60 },
    updated_by: 'สมหญิง ใจดี',
    updated_at: at('09:00', '2026-12-01'),
  },
];
const settingsResponse = (): AdminSettingsResponse => ({ values, meta: meta() });

export const routes: FixtureRoute[] = [
  ['GET', '/admin/dashboard', () => dashboard()],
  [
    'GET',
    '/admin/today-players',
    (_p, _b, query) => {
      const before = Number(query.get('before') ?? 0);
      const limit = Number(query.get('limit') ?? 20);
      const all = todayPlayers().filter((r) => !before || r.run_id < before);
      const rows = all.slice(0, limit);
      return { rows, next: all.length > limit ? rows[rows.length - 1].run_id : null };
    },
  ],
  ['GET', '/admin/finance/summary', () => summary()],
  [
    'GET',
    '/admin/orders',
    (_p, _b, query) => {
      const st = query.get('status') ?? 'all';
      const text = (query.get('q') ?? '').trim();
      const rows = orders
        .filter((o) =>
          st === 'paid'
            ? ['paid', 'partially_refunded'].includes(o.status)
            : st === 'awaiting'
              ? ['pending', 'invoiced'].includes(o.status)
              : st === 'refunded'
                ? ['refunded', 'partially_refunded'].includes(o.status)
                : st === 'failed'
                  ? o.status === 'failed'
                  : true,
        )
        .filter((o) => !text || [o.order_code, o.buyer.nickname, o.group_name ?? ''].some((s) => s.includes(text)))
        .map(row);
      return { from: TODAY, to: TODAY, rows, page: 1, per_page: 50, total: rows.length };
    },
  ],
  ['GET', '/admin/orders/:id', (p) => findOrder(p.id)],
  [
    'POST',
    '/admin/orders/:id/refund',
    (p, b: { kind: 'full' | 'seats'; seats?: number; reason?: string; outage?: boolean }) => {
      const o = findOrder(p.id);
      if (!b?.reason || b.reason.trim().length < 3) throw new ApiError('VALIDATION', 400);
      if (!['paid', 'partially_refunded'].includes(o.status)) throw new ApiError('NOT_REFUNDABLE', 409);
      let amount: number;
      let seats: number;
      if (b.kind === 'full') {
        if (!o.can_refund_full && !b.outage) throw new ApiError('ALREADY_CHECKED_IN', 409);
        amount = o.amount - o.refunded_amount;
        seats = o.seats;
        o.status = 'refunded';
        o.runs = o.runs.map((r) => ({ ...r, status: 'refunded' }));
        o.can_refund_full = false;
        o.refundable_seats = 0;
      } else {
        const n = Number(b.seats ?? 0);
        if (!o.refundable_seats) throw new ApiError('NO_UNUSED_SEATS', 409);
        if (n < 1 || n > o.refundable_seats)
          throw new ApiError('SEATS_OUT_OF_RANGE', 409, undefined, { unused: o.refundable_seats });
        seats = n;
        amount = n * o.price_each;
        o.status = 'partially_refunded';
        o.refundable_seats -= n;
        if (o.group) o.group.seats -= n;
      }
      o.refunded_amount += amount;
      const refund: AdminRefundRow = {
        id: refunds.length + 1,
        order_id: o.id,
        order_code: o.order_code,
        buyer_nickname: o.buyer.nickname,
        kind: b.kind,
        seats,
        amount,
        reason: b.reason.trim(),
        outage: !!b.outage,
        gp_reversed: b.kind === 'full' && o.runs[0]?.stations_checked_in ? -60 : 0,
        provider: o.method === 'invoice' ? 'manual' : 'mock',
        refund_ref: `rf_${o.id}_${refunds.length + 1}`,
        staff_name: 'สมหญิง ใจดี',
        created_at: new Date().toISOString(),
      };
      refunds.unshift(refund);
      o.refunds.unshift(refund);
      return { refund, order: o };
    },
  ],
  [
    'POST',
    '/admin/orders/:id/invoice-paid',
    (p, b: { reference?: string }) => {
      const o = findOrder(p.id);
      if (o.status !== 'invoiced') throw new ApiError('NOT_INVOICED', 409);
      o.status = 'paid';
      o.paid_at = new Date().toISOString();
      o.gateway_ref = b?.reference || null;
      o.invoice_due = null;
      o.refundable_seats = o.group ? o.group.seats - o.group.members : 0;
      return o;
    },
  ],
  ['GET', '/admin/refunds', () => ({ from: TODAY, to: TODAY, rows: refunds })],
  [
    'GET',
    '/admin/refunds/candidates',
    () => [
      { order: row(orders[3]), why: 'duplicate' },
      { order: row(orders[1]), why: 'after_close' },
    ],
  ],
  [
    'GET',
    '/admin/players',
    (_p, _b, query) => {
      const text = (query.get('q') ?? '').trim();
      const scope = query.get('scope') === 'today' ? 'today' : 'all';
      const tail = /^[0-9xX\s\-+]+$/.test(text) ? (text.split(/[xX]/).pop() ?? '').replace(/\D/g, '').slice(-4) : '';
      const rows = players
        .filter((p) => (tail.length === 4 ? p.phone_masked.endsWith(tail) : p.nickname.includes(text)))
        .map((p) => ({ ...strip(p), last_play_at: at('14:20'), phone_players: 1 }));
      return { scope, q: text, page: 1, per_page: 20, total: rows.length, gp_adjust_max: 5000, rows };
    },
  ],
  [
    'GET',
    '/admin/players/summary',
    () => ({
      total: players.length,
      new_today: 0,
      new_yesterday: 0,
      under15: players.filter((p) => p.age_group === 'under15').length,
      gp_unused: players.reduce((sum, p) => sum + p.gp, 0),
      temp_codes: 0,
    }),
  ],
  [
    'POST',
    '/admin/players/delete',
    (_p, b: { ids: number[]; reason: string }) => {
      const gone = b.ids.map((id) => players.indexOf(findPlayer(String(id))));
      for (const i of gone.sort((x, y) => y - x)) players.splice(i, 1);
      return { ok: true, deleted: gone.length };
    },
  ],
  [
    'POST',
    '/admin/players/:id/temp-pin',
    (p) => {
      findPlayer(p.id);
      return { temp_code: '730591', expires_at: new Date(Date.now() + 15 * 60_000).toISOString() };
    },
  ],
  ['GET', '/admin/players/:id', (p) => findPlayer(p.id)],
  [
    'POST',
    '/admin/players/:id/gp-adjust',
    (p, b: { delta: number; reason: string }) => {
      const pl = findPlayer(p.id);
      if (!Number.isInteger(b?.delta) || !b.delta || !b.reason || b.reason.trim().length < 3)
        throw new ApiError('VALIDATION', 400);
      if (Math.abs(b.delta) > 5000) throw new ApiError('GP_ADJUST_TOO_LARGE', 400, undefined, { max: 5000 });
      if (pl.gp + b.delta < 0) throw new ApiError('GP_NOT_ENOUGH', 409, undefined, { balance: pl.gp });
      pl.gp += b.delta;
      const id = 100 + pl.ledger.length;
      pl.ledger.unshift({
        id,
        delta: b.delta,
        reason: 'staff_adjust',
        note: b.reason.trim(),
        staff_name: 'สมหญิง ใจดี',
        created_at: new Date().toISOString(),
      });
      return { player: strip(pl), ledger_id: id };
    },
  ],
  ['GET', '/admin/names/reported', () => reported],
  ['GET', '/admin/settings', () => settingsResponse()],
  [
    'PUT',
    '/admin/settings',
    (_p, b: { changes: Record<string, unknown> }) => {
      for (const [k, v] of Object.entries(b?.changes ?? {})) {
        if (!(k in values)) throw new ApiError('SETTING_NOT_FOUND', 404);
        if (JSON.stringify(values[k]) === JSON.stringify(v)) continue;
        history.unshift({
          id: history.length + 1,
          key: k,
          old_value: values[k],
          new_value: v,
          updated_by: 'สมหญิง ใจดี',
          updated_at: new Date().toISOString(),
        });
        values[k] = structuredClone(v);
      }
      return settingsResponse();
    },
  ],
  [
    'GET',
    '/admin/settings/history',
    (_p, _b, query) => {
      const key = query.get('key');
      const rows = history.filter((h) => !key || h.key === key);
      return { rows, page: 1, per_page: 20, total: rows.length };
    },
  ],
  ['POST', '/admin/stations/qr-print/printed', () => ({ ok: true })],
];
