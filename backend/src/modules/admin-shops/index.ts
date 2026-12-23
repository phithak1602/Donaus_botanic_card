// AdminShops (/api/admin/shops …, 08): shops (name 3 languages, kind, code for ShopLogin, location, joined / paused),
// shop staff accounts (create with a password, reset it, disable), the numbers of a date range (stats, report
// CSV) and the reward items players buy with GP (rewards.ts). Contract: shared/src/api-rewards.ts "back office".
// Roles: every staff account manages shops, shop accounts and reward items. Every change is audited in the same transaction (never a password).
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import type {
  AdminShopRow,
  AdminShopsResponse,
  AdminShopsStats,
  AdminShopStaff,
  AdminShopStaffCreated,
  ShopStaffRole,
} from '@bcq/shared';
import { defaultShopCode, SHOP_KINDS, shopCodeKey } from '@bcq/shared';
import { exec, getPool, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { ah, conflict, notFound } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { parseRange, type DayRange } from '../../lib/range';
import { now } from '../../lib/time';
import { staffSession } from '../admin/staff';
import { seasonStartDay } from '../leaderboard/season';
import { csvCell } from '../shop';
import { adminRewardsRouter } from './rewards';
import { adminTreesRouter } from './trees';

export const adminShopsRouter = Router();
adminShopsRouter.use(adminRewardsRouter);
adminShopsRouter.use(adminTreesRouter);

/** bcrypt cost of shop staff passwords (same as the accounts made by create-admin). */
const BCRYPT_COST = 10;

export const KIND_TH: Record<(typeof SHOP_KINDS)[number], string> = {
  drink: 'เครื่องดื่ม',
  food: 'อาหาร',
  souvenir: 'ของที่ระลึก',
  plants: 'ต้นไม้',
  other: 'อื่น ๆ',
};

// ── rows ──────────────────────────────────────────────────────────────────────────────────────

interface ShopDbRow {
  id: number;
  code: string | null;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  shop_kind: AdminShopRow['kind'];
  location_th: string | null;
  location_en: string | null;
  location_zh: string | null;
  active: number;
  created_at: Date;
}

interface StaffDbRow {
  id: number;
  shop_id: number;
  display_name: string;
  role: ShopStaffRole;
  login: string;
  active: number;
  last_login_at: Date | null;
  created_at: Date;
}

const SHOP_COLS =
  'id, code, name_th, name_en, name_zh, shop_kind, location_th, location_en, location_zh, active, created_at';
// never select password_hash here
const STAFF_COLS = 'id, shop_id, display_name, role, login, active, last_login_at, created_at';

const iso = (d: Date | null) => (d == null ? null : new Date(d).toISOString());

export const toAdminStaff = (r: StaffDbRow): AdminShopStaff => ({
  id: Number(r.id),
  shop_id: Number(r.shop_id),
  display_name: r.display_name,
  username: r.login,
  role: r.role,
  active: !!Number(r.active),
  last_login_at: iso(r.last_login_at),
  created_at: iso(r.created_at)!,
});

interface ShopTotals {
  count: number;
  discount_count: number;
  discount_baht: number;
  gp_used: number;
  items: number;
}

const NO_REDEMPTIONS: ShopTotals = { count: 0, discount_count: 0, discount_baht: 0, gp_used: 0, items: 0 };
const baht = (v: number | string | null) => Math.round(Number(v ?? 0) * 100) / 100;

async function shopTotals(db: Db, { start, end }: DayRange): Promise<Map<number, ShopTotals>> {
  const rows = await q<{ shop_id: number; n: number; d: number; baht: string | null; gp: number; items: number }>(
    db,
    `SELECT shop_id, COUNT(*) AS n, SUM(kind = 'discount') AS d, SUM(discount_baht) AS baht, SUM(gp_used) AS gp,
            SUM(kind = 'item') AS items
       FROM redemptions
      WHERE status = 'redeemed' AND shop_id IS NOT NULL AND redeemed_at >= ? AND redeemed_at < ?
      GROUP BY shop_id`,
    [start, end],
  );
  return new Map(
    rows.map((r) => [
      Number(r.shop_id),
      {
        count: Number(r.n),
        discount_count: Number(r.d),
        discount_baht: baht(r.baht),
        gp_used: Number(r.gp),
        items: Number(r.items),
      },
    ]),
  );
}

async function shopRows(db: Db, onlyId?: number): Promise<AdminShopRow[]> {
  const [shops, staff] = await Promise.all([
    q<ShopDbRow>(
      db,
      `SELECT ${SHOP_COLS} FROM shops${onlyId ? ' WHERE id = ?' : ''} ORDER BY id LIMIT 200`,
      onlyId ? [onlyId] : [],
    ),
    q<StaffDbRow>(
      db,
      `SELECT ${STAFF_COLS} FROM shop_staff${onlyId ? ' WHERE shop_id = ?' : ''} ORDER BY active DESC, role = 'lead' DESC, id LIMIT 2000`,
      onlyId ? [onlyId] : [],
    ),
  ]);
  return shops.map((r) => ({
    id: Number(r.id),
    code: r.code ?? defaultShopCode(Number(r.id)),
    name_th: r.name_th,
    name_en: r.name_en,
    name_zh: r.name_zh,
    kind: r.shop_kind,
    location_th: r.location_th,
    location_en: r.location_en,
    location_zh: r.location_zh,
    active: !!Number(r.active),
    staff: staff.filter((x) => Number(x.shop_id) === Number(r.id)).map(toAdminStaff),
    created_at: iso(r.created_at)!,
  }));
}

async function oneShop(db: Db, id: number): Promise<AdminShopRow> {
  const [shop] = await shopRows(db, id);
  if (!shop) throw notFound('SHOP_NOT_FOUND');
  return shop;
}

// ── shops ─────────────────────────────────────────────────────────────────────────────────────

adminShopsRouter.get(
  '/admin/shops',
  ...staffSession(),
  ah(async (_req, res) => {
    const out: AdminShopsResponse = { shops: await shopRows(getPool()) };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

const STATS_MAX_DAYS = 400;
const DAY_MS = 86_400_000;
const TOP_REWARDS = 10;

function daysOf({ from, to }: DayRange): string[] {
  const days: string[] = [];
  const last = Date.parse(`${to}T00:00:00Z`);
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= last; t += DAY_MS)
    days.push(new Date(t).toISOString().slice(0, 10));
  return days;
}

adminShopsRouter.get(
  '/admin/shops/stats',
  ...staffSession(),
  ah(async (req, res) => {
    const range = parseRange(req.query, { maxDays: STATS_MAX_DAYS });
    const db = getPool();
    const [perDay, perShop, perReward, seasonStart] = await Promise.all([
      q<{ day: string; baht: string | null; n: number }>(
        db,
        `SELECT DATE_FORMAT(redeemed_at + INTERVAL 7 HOUR, '%Y-%m-%d') AS day, SUM(discount_baht) AS baht, COUNT(*) AS n
           FROM redemptions
          WHERE status = 'redeemed' AND kind = 'discount' AND redeemed_at >= ? AND redeemed_at < ?
          GROUP BY day`,
        [range.start, range.end],
      ),
      shopTotals(db, range),
      q<{ id: number; name_th: string; n: number }>(
        db,
        `SELECT w.id, w.name_th, d.n
           FROM (SELECT reward_id, COUNT(*) AS n FROM redemptions
                  WHERE status = 'redeemed' AND kind = 'item' AND redeemed_at >= ? AND redeemed_at < ?
                  GROUP BY reward_id) d
           JOIN rewards w ON w.id = d.reward_id
          ORDER BY d.n DESC, w.sort_order, w.id`,
        [range.start, range.end],
      ),
      seasonStartDay(db),
    ]);
    const byDay = new Map(perDay.map((r) => [r.day, r]));
    const out: AdminShopsStats = {
      from: range.from,
      to: range.to,
      season_start: seasonStart,
      discount: {
        total_baht: baht(perDay.reduce((sum, r) => sum + Number(r.baht ?? 0), 0)),
        count: perDay.reduce((sum, r) => sum + Number(r.n), 0),
        days: daysOf(range).map((date) => ({
          date,
          baht: baht(byDay.get(date)?.baht ?? 0),
          count: Number(byDay.get(date)?.n ?? 0),
        })),
      },
      shops: [...perShop]
        .filter(([, t]) => t.discount_count > 0)
        .map(([id, t]) => ({ id, count: t.discount_count, discount_baht: t.discount_baht })),
      rewards: {
        total: perReward.reduce((sum, r) => sum + Number(r.n), 0),
        items: perReward
          .slice(0, TOP_REWARDS)
          .map((r) => ({ id: Number(r.id), name_th: r.name_th, count: Number(r.n) })),
      },
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

const text = (max: number) => z.string().trim().min(1).max(max);
/** optional text: '' or null clears it */
const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : v));
const codeField = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9-]{1,19}$/, 'code: 2–20 of A–Z 0–9 -'));

const shopFields = {
  name_th: text(120),
  name_en: optText(120),
  name_zh: optText(120),
  kind: z.enum(SHOP_KINDS),
  code: codeField,
  location_th: optText(160),
  location_en: optText(160),
  location_zh: optText(160),
  active: z.boolean(),
};
const createShopBody = z.object({ ...shopFields, code: codeField.optional(), active: z.boolean().optional() }).strict();
const patchShopBody = z
  .object(shopFields)
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to change' });

const SHOP_PATCH_COLS = [
  'code',
  'name_th',
  'name_en',
  'name_zh',
  'kind',
  'location_th',
  'location_en',
  'location_zh',
  'active',
] as const;
const colOf = (k: (typeof SHOP_PATCH_COLS)[number]) => (k === 'kind' ? 'shop_kind' : k);

/** A code must be unique also in its loose form (SHOP-3 = SHOP-03) and against the default code of shops without one. */
async function assertCodeFree(db: Db, code: string, selfId: number | null) {
  const key = shopCodeKey(code);
  const rows = await q<{ id: number; code: string | null }>(db, 'SELECT id, code FROM shops FOR UPDATE');
  const clash = rows.find(
    (r) => Number(r.id) !== selfId && shopCodeKey(r.code ?? defaultShopCode(Number(r.id))) === key,
  );
  if (clash) throw conflict('SHOP_CODE_TAKEN', 'Another shop uses this code', { shop_id: Number(clash.id) });
}

const isDup = (e: unknown) => (e as { code?: string })?.code === 'ER_DUP_ENTRY';

adminShopsRouter.post(
  '/admin/shops',
  ...staffSession(),
  ah(async (req, res) => {
    const b = parse(createShopBody, req.body);
    const id = await tx(async (conn) => {
      if (b.code) await assertCodeFree(conn, b.code, null);
      const r = await exec(
        conn,
        `INSERT INTO shops (code, name_th, name_en, name_zh, shop_kind, location_th, location_en, location_zh, active, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          b.code ?? null,
          b.name_th,
          b.name_en ?? null,
          b.name_zh ?? null,
          b.kind,
          b.location_th ?? null,
          b.location_en ?? null,
          b.location_zh ?? null,
          b.active === false ? 0 : 1,
          now(),
        ],
      );
      const newId = Number(r.insertId);
      let code = b.code;
      if (!code) {
        code = defaultShopCode(newId);
        await assertCodeFree(conn, code, newId);
        await exec(conn, 'UPDATE shops SET code = ? WHERE id = ?', [code, newId]);
      }
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'shop_create',
        target: `shop:${newId}`,
        payload: { ...b, code },
      });
      return newId;
    }).catch((e) => {
      throw isDup(e) ? conflict('SHOP_CODE_TAKEN') : e;
    });
    res.status(201).json(await oneShop(getPool(), id));
  }),
);

adminShopsRouter.patch(
  '/admin/shops/:id',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const b = parse(patchShopBody, req.body);
    await tx(async (conn) => {
      const before = await one<ShopDbRow>(conn, `SELECT ${SHOP_COLS} FROM shops WHERE id = ? FOR UPDATE`, [id]);
      if (!before) throw notFound('SHOP_NOT_FOUND');
      if (b.code) await assertCodeFree(conn, b.code, id);
      const keys = SHOP_PATCH_COLS.filter((k) => k in b);
      const vals = keys.map((k) => {
        const v = b[k];
        return typeof v === 'boolean' ? (v ? 1 : 0) : (v ?? null);
      });
      await exec(conn, `UPDATE shops SET ${keys.map((k) => `${colOf(k)} = ?`).join(', ')} WHERE id = ?`, [...vals, id]);
      const was: Record<string, unknown> = {};
      for (const k of keys) {
        const v = (before as unknown as Record<string, unknown>)[colOf(k)];
        was[k] = k === 'active' ? !!Number(v) : (v ?? null);
      }
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'shop_update',
        target: `shop:${id}`,
        payload: { before: was, after: b },
      });
    }).catch((e) => {
      throw isDup(e) ? conflict('SHOP_CODE_TAKEN') : e;
    });
    res.json(await oneShop(getPool(), id));
  }),
);

// ── report CSV ────────────────────────────────────────────────────────────────────────────────

/** UTF-8 byte order mark: Excel opens the Thai text correctly only with it. */
const BOM = String.fromCharCode(0xfeff);

adminShopsRouter.get(
  '/admin/shops/report.csv',
  ...staffSession(),
  ah(async (req, res) => {
    const range = parseRange(req.query, { maxDays: STATS_MAX_DAYS });
    const [shops, totals] = await Promise.all([shopRows(getPool()), shopTotals(getPool(), range)]);
    const head = [
      'ตั้งแต่',
      'ถึง',
      'รหัสร้าน',
      'ร้าน',
      'ประเภท',
      'สถานะ',
      'บัญชีพนักงาน',
      'รายการ',
      'ส่วนลดรวม (บาท)',
      'GP ที่หัก',
      'ของรางวัล (ชิ้น)',
    ];
    const lines = [head.map(csvCell).join(',')];
    for (const x of shops) {
      const t = totals.get(x.id) ?? NO_REDEMPTIONS;
      lines.push(
        [
          range.from,
          range.to,
          x.code,
          x.name_th,
          KIND_TH[x.kind],
          x.active ? 'ร่วมรายการ' : 'พักรายการ',
          x.staff.filter((a) => a.active).length,
          t.count,
          t.discount_baht,
          t.gp_used,
          t.items,
        ]
          .map(csvCell)
          .join(','),
      );
    }
    const sum = (key: keyof ShopTotals) => baht(shops.reduce((a, x) => a + (totals.get(x.id)?.[key] ?? 0), 0));
    lines.push(
      [
        'รวม',
        '',
        '',
        `${shops.length} ร้าน`,
        '',
        '',
        '',
        sum('count'),
        sum('discount_baht'),
        sum('gp_used'),
        sum('items'),
      ]
        .map(csvCell)
        .join(','),
    );
    await audit(getPool(), {
      actorType: 'staff',
      actorId: req.staff!.sub,
      action: 'shop_report_export',
      target: 'shops',
      payload: { from: range.from, to: range.to },
    });
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="shops-${range.from}_${range.to}.csv"`);
    res.set('Cache-Control', 'no-store');
    res.send(BOM + lines.join('\r\n') + '\r\n');
  }),
);

// ── shop staff accounts ───────────────────────────────────────────────────────────────────────

/** Readable generated password: 10 characters without look-alikes (0/O, 1/l/I). */
const PW_CHARS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function generatePassword(n = 10): string {
  let s = '';
  for (let i = 0; i < n; i++) s += PW_CHARS[randomInt(PW_CHARS.length)];
  return s;
}

const password = z.string().min(8).max(200);
const createStaffBody = z
  .object({
    display_name: text(100),
    username: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9._-]{3,60}$/, 'username: 3–60 of a–z 0–9 . _ -'),
    role: z.enum(['lead', 'staff']).optional(),
    password: password.optional(),
  })
  .strict();
const patchStaffBody = z
  .object({ display_name: text(100), role: z.enum(['lead', 'staff']), active: z.boolean() })
  .partial()
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to change' });
const passwordBody = z.object({ password: password.optional() }).strict();

async function staffRow(db: Db, id: number, lock = false) {
  return one<StaffDbRow>(db, `SELECT ${STAFF_COLS} FROM shop_staff WHERE id = ?${lock ? ' FOR UPDATE' : ''}`, [id]);
}

adminShopsRouter.post(
  '/admin/shops/:id/staff',
  ...staffSession(),
  ah(async (req, res) => {
    const { id: shopId } = parse(idParam, req.params);
    const b = parse(createStaffBody, req.body);
    const plain = b.password ?? generatePassword();
    const hash = await bcrypt.hash(plain, BCRYPT_COST);
    const staffId = await tx(async (conn) => {
      const shop = await one(conn, 'SELECT id FROM shops WHERE id = ? FOR UPDATE', [shopId]);
      if (!shop) throw notFound('SHOP_NOT_FOUND');
      const taken = await one(conn, 'SELECT id FROM shop_staff WHERE login = ?', [b.username]);
      if (taken) throw conflict('LOGIN_TAKEN', 'This username is used by another account');
      const r = await exec(
        conn,
        'INSERT INTO shop_staff (shop_id, display_name, role, login, password_hash, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)',
        [shopId, b.display_name, b.role ?? 'staff', b.username, hash, now()],
      );
      const newId = Number(r.insertId);
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'shop_staff_create',
        target: `shop_staff:${newId}`,
        payload: {
          shop_id: shopId,
          display_name: b.display_name,
          username: b.username,
          role: b.role ?? 'staff',
          password: b.password ? 'set' : 'generated',
        },
      });
      return newId;
    }).catch((e) => {
      throw isDup(e) ? conflict('LOGIN_TAKEN') : e;
    });
    const out: AdminShopStaffCreated = { staff: toAdminStaff((await staffRow(getPool(), staffId))!), password: plain };
    res.set('Cache-Control', 'no-store');
    res.status(201).json(out);
  }),
);

adminShopsRouter.patch(
  '/admin/shop-staff/:id',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const b = parse(patchStaffBody, req.body);
    await tx(async (conn) => {
      const before = await staffRow(conn, id, true);
      if (!before) throw notFound('SHOP_STAFF_NOT_FOUND');
      const keys = (['display_name', 'role', 'active'] as const).filter((k) => k in b);
      const vals = keys.map((k) => (k === 'active' ? (b.active ? 1 : 0) : b[k]));
      await exec(conn, `UPDATE shop_staff SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...vals, id]);
      const was: Record<string, unknown> = {};
      for (const k of keys) was[k] = k === 'active' ? !!Number(before.active) : before[k];
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'shop_staff_update',
        target: `shop_staff:${id}`,
        payload: { shop_id: Number(before.shop_id), before: was, after: b },
      });
    });
    res.json(toAdminStaff((await staffRow(getPool(), id))!));
  }),
);

adminShopsRouter.post(
  '/admin/shop-staff/:id/password',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const b = parse(passwordBody, req.body ?? {});
    const plain = b.password ?? generatePassword();
    const hash = await bcrypt.hash(plain, BCRYPT_COST);
    await tx(async (conn) => {
      const before = await staffRow(conn, id, true);
      if (!before) throw notFound('SHOP_STAFF_NOT_FOUND');
      await exec(conn, 'UPDATE shop_staff SET password_hash = ? WHERE id = ?', [hash, id]);
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'shop_staff_password',
        target: `shop_staff:${id}`,
        payload: { shop_id: Number(before.shop_id), password: b.password ? 'set' : 'generated' },
      });
    });
    res.set('Cache-Control', 'no-store');
    res.json({ password: plain });
  }),
);
