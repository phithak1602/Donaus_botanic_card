// AdminShops (/api/admin/shops …, 08): shops (name 3 languages, kind, code for ShopLogin, location, joined / paused),
// shop staff accounts (create with a password, reset it, disable), the discount report per shop (month + today,
// CSV) and the reward items players buy with GP (rewards.ts). Contract: shared/src/api-rewards.ts "back office".
// Roles: admin and staff both manage shops and shop accounts (staff only lose finance + settings); reward items are
// game settings, so changing them is admin only. Every change is audited in the same transaction (never a password).
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import type {
  AdminShopRow,
  AdminShopsResponse,
  AdminShopStaff,
  AdminShopStaffCreated,
  ShopRedeemStats,
  ShopStaffRole,
} from '@bcq/shared';
import { defaultShopCode, SHOP_KINDS, shopCodeKey, zonedTimeToUtc } from '@bcq/shared';
import { exec, getPool, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { ah, conflict, notFound } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { now, today } from '../../lib/time';
import { settings, tz } from '../../settings';
import { staffSession } from '../admin/staff';
import { csvCell } from '../shop';
import { adminRewardsRouter } from './rewards';

export const adminShopsRouter = Router();
adminShopsRouter.use(adminRewardsRouter);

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

const EMPTY: ShopRedeemStats = { count: 0, discount_baht: 0, gp_used: 0, items: 0 };

async function stats(db: Db, from: Date, to: Date, shopId?: number): Promise<Map<number, ShopRedeemStats>> {
  const rows = await q<{ shop_id: number; n: number; baht: number | null; gp: number | null; items: number | null }>(
    db,
    `SELECT shop_id, COUNT(*) AS n, SUM(discount_baht) AS baht, SUM(gp_used) AS gp, SUM(kind = 'item') AS items
       FROM redemptions
      WHERE status = 'redeemed' AND shop_id IS NOT NULL AND redeemed_at >= ? AND redeemed_at < ?${shopId ? ' AND shop_id = ?' : ''}
      GROUP BY shop_id`,
    shopId ? [from, to, shopId] : [from, to],
  );
  return new Map(
    rows.map((r) => [
      Number(r.shop_id),
      {
        count: Number(r.n),
        discount_baht: Math.round(Number(r.baht ?? 0) * 100) / 100,
        gp_used: Number(r.gp ?? 0),
        items: Number(r.items ?? 0),
      },
    ]),
  );
}

const monthRe = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Bangkok month 'YYYY-MM' → [start, end) in UTC. */
function monthRange(month: string, zone: string): [Date, Date] {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return [zonedTimeToUtc(`${month}-01`, '00:00', zone), zonedTimeToUtc(`${next}-01`, '00:00', zone)];
}

async function shopRows(db: Db, month: string, onlyId?: number): Promise<{ today: string; shops: AdminShopRow[] }> {
  const s = await settings();
  const zone = tz(s);
  const day = today(s, now());
  const [mFrom, mTo] = monthRange(month, zone);
  const dFrom = zonedTimeToUtc(day, '00:00', zone);
  const dTo = new Date(dFrom.getTime() + 24 * 3600_000);
  const [shops, staff, byMonth, byDay] = await Promise.all([
    q<ShopDbRow>(
      db,
      `SELECT ${SHOP_COLS} FROM shops${onlyId ? ' WHERE id = ?' : ''} ORDER BY active DESC, id`,
      onlyId ? [onlyId] : [],
    ),
    q<StaffDbRow>(
      db,
      `SELECT ${STAFF_COLS} FROM shop_staff${onlyId ? ' WHERE shop_id = ?' : ''} ORDER BY active DESC, role = 'lead' DESC, id`,
      onlyId ? [onlyId] : [],
    ),
    stats(db, mFrom, mTo, onlyId),
    stats(db, dFrom, dTo, onlyId),
  ]);
  return {
    today: day,
    shops: shops.map((r) => ({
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
      month: byMonth.get(Number(r.id)) ?? { ...EMPTY },
      today: byDay.get(Number(r.id)) ?? { ...EMPTY },
      created_at: iso(r.created_at)!,
    })),
  };
}

async function oneShop(db: Db, id: number): Promise<AdminShopRow> {
  const s = await settings();
  const month = today(s, now()).slice(0, 7);
  const { shops } = await shopRows(db, month, id);
  if (!shops[0]) throw notFound('SHOP_NOT_FOUND');
  return shops[0];
}

// ── shops ─────────────────────────────────────────────────────────────────────────────────────

const monthQuery = z.object({ month: z.string().regex(monthRe).optional() });

adminShopsRouter.get(
  '/admin/shops',
  ...staffSession(),
  ah(async (req, res) => {
    const { month: m } = parse(monthQuery, req.query);
    const s = await settings();
    const month = m ?? today(s, now()).slice(0, 7);
    const { today: day, shops } = await shopRows(getPool(), month);
    const out: AdminShopsResponse = { month, today: day, shops };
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
    const { month: m } = parse(monthQuery, req.query);
    const s = await settings();
    const month = m ?? today(s, now()).slice(0, 7);
    const { shops } = await shopRows(getPool(), month);
    const head = [
      'เดือน',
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
      lines.push(
        [
          month,
          x.code,
          x.name_th,
          KIND_TH[x.kind],
          x.active ? 'ร่วมรายการ' : 'พักรายการ',
          x.staff.filter((a) => a.active).length,
          x.month.count,
          x.month.discount_baht,
          x.month.gp_used,
          x.month.items,
        ]
          .map(csvCell)
          .join(','),
      );
    }
    const sum = (f: (r: AdminShopRow) => number) => Math.round(shops.reduce((a, r) => a + f(r), 0) * 100) / 100;
    lines.push(
      [
        'รวม',
        '',
        `${shops.length} ร้าน`,
        '',
        '',
        '',
        sum((r) => r.month.count),
        sum((r) => r.month.discount_baht),
        sum((r) => r.month.gp_used),
        sum((r) => r.month.items),
      ]
        .map(csvCell)
        .join(','),
    );
    await audit(getPool(), {
      actorType: 'staff',
      actorId: req.staff!.sub,
      action: 'shop_report_export',
      target: 'shops',
      payload: { month },
    });
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="shops-${month}.csv"`);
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
