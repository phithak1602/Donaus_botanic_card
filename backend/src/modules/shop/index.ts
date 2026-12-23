// Shop app (/api/shop/*, Thai only, cookie bcq_shop 12 h): login/logout/me, look up a redemption QR, confirm it
// (one transaction: GP deducted + shop/staff/bill recorded), the shop's day history and its CSV (08, 03 §7).
import { Router, type NextFunction, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { ShopConfirmResponse, ShopHistoryResponse, ShopHistoryRow, ShopMe, ShopRedemptionView } from '@bcq/shared';
import { defaultShopCode, gpToBaht, shopCodeKey, zonedTimeToUtc } from '@bcq/shared';
import { exec, getPool, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { clearSession, COOKIE, passwordStamp, requireShop, setSession, verify, type ShopClaims } from '../../lib/auth';
import { ah, bad, notFound, unauthorized } from '../../lib/errors';
import { limiter, parse } from '../../lib/http';
import { now, today } from '../../lib/time';
import { settings, tz } from '../../settings';
import { SHOP_VIEW_COLS, toShopView } from '../rewards';
import { notifyRedemption } from '../redemptions/realtime';
import {
  assertUsable,
  byToken,
  confirmRedemption,
  i18n,
  rateOf,
  resolveToken,
  shortCodeOf,
} from '../redemptions/service';

export const shopRouter = Router();

interface ShopStaffRow {
  id: number;
  shop_id: number;
  display_name: string;
  login: string;
  password_hash: string;
  active: number;
  shop_active: number;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  shop_kind: 'drink' | 'food' | 'souvenir' | 'plants' | 'other';
  shop_code: string | null;
  location_th: string | null;
  location_en: string | null;
  location_zh: string | null;
}

const STAFF_SQL = `SELECT ss.id, ss.shop_id, ss.display_name, ss.login, ss.password_hash, ss.active,
  s.active AS shop_active, s.name_th, s.name_en, s.name_zh, s.shop_kind, s.code AS shop_code, s.location_th, s.location_en, s.location_zh
  FROM shop_staff ss JOIN shops s ON s.id = ss.shop_id`;

const toShopMe = (r: ShopStaffRow): ShopMe => ({
  id: Number(r.id),
  username: r.login,
  display_name: r.display_name,
  shop: toShopView({ ...r, id: r.shop_id }),
  code: r.shop_code ?? defaultShopCode(Number(r.shop_id)),
});

const activeShopStaff = (db: Db, id: number) =>
  one<ShopStaffRow>(db, `${STAFF_SQL} WHERE ss.id = ? AND ss.active = 1 AND s.active = 1`, [id]);

/** requireShop + the account and its shop must still be active (a disabled account loses access at once) and the
 *  password the same as at sign-in (AdminShops "reset password" signs the account out everywhere at once). */
const shopSession = [
  requireShop,
  ah(async (req: Request, res: Response, next: NextFunction) => {
    const row = await activeShopStaff(getPool(), req.shop!.sub);
    if (!row || req.shop!.pw !== passwordStamp(row.password_hash)) {
      clearSession(res, 'shop');
      throw unauthorized('NO_SESSION');
    }
    req.shop = { aud: 'shop', sub: Number(row.id), shop: Number(row.shop_id), pw: req.shop!.pw };
    next();
  }),
];

// a real bcrypt hash so an unknown login costs the same time as a wrong password
let dummyHash: string | null = null;
const dummy = () => (dummyHash ??= bcrypt.hashSync('not-a-real-password-bcq-shop', 10));

const loginBody = z.object({
  username: z.string().trim().min(1).max(60),
  password: z.string().min(1).max(200),
  shop_code: z.string().trim().max(40).optional(),
});

shopRouter.post(
  '/shop/auth/login',
  limiter({ windowMs: 15 * 60_000, limit: 10 }),
  ah(async (req, res) => {
    const { username, password, shop_code: typedCode } = parse(loginBody, req.body);
    const db = getPool();
    const row = await one<ShopStaffRow>(db, `${STAFF_SQL} WHERE ss.login = ?`, [username]);
    const ok = await bcrypt.compare(password, row?.password_hash ?? dummy());
    if (!row || !ok || !Number(row.active) || !Number(row.shop_active)) {
      await audit(db, {
        actorType: 'shop_staff',
        actorId: row ? Number(row.id) : null,
        action: 'shop_login_failed',
        target: `shop_staff:${username}`,
        payload: { ip: req.ip, reason: !row ? 'unknown' : !ok ? 'password' : 'inactive' },
      });
      throw unauthorized('LOGIN_FAILED');
    }
    // the code typed on ShopLogin must be the account's shop (a shared counter device signed into the wrong shop)
    if (typedCode && shopCodeKey(typedCode) !== shopCodeKey(row.shop_code ?? defaultShopCode(Number(row.shop_id)))) {
      await audit(db, {
        actorType: 'shop_staff',
        actorId: Number(row.id),
        action: 'shop_login_failed',
        target: `shop_staff:${username}`,
        payload: { ip: req.ip, reason: 'shop_code', typed: typedCode.slice(0, 40) },
      });
      throw unauthorized('SHOP_CODE_MISMATCH');
    }
    await exec(db, 'UPDATE shop_staff SET last_login_at = ? WHERE id = ?', [now(), row.id]);
    await audit(db, {
      actorType: 'shop_staff',
      actorId: Number(row.id),
      action: 'shop_login',
      target: `shop:${row.shop_id}`,
      payload: { ip: req.ip },
    });
    setSession(res, {
      aud: 'shop',
      sub: Number(row.id),
      shop: Number(row.shop_id),
      pw: passwordStamp(row.password_hash),
    });
    res.json(toShopMe(row));
  }),
);

shopRouter.post(
  '/shop/auth/logout',
  ah(async (req, res) => {
    const t = req.cookies?.[COOKIE.shop];
    const c = t ? verify<ShopClaims>(t, 'shop') : null;
    if (c)
      await audit(getPool(), {
        actorType: 'shop_staff',
        actorId: c.sub,
        action: 'shop_logout',
        target: `shop:${c.shop}`,
      });
    clearSession(res, 'shop');
    res.json({ ok: true });
  }),
);

shopRouter.get(
  '/shop/me',
  ...shopSession,
  ah(async (req, res) => {
    const row = (await activeShopStaff(getPool(), req.shop!.sub))!;
    res.json(toShopMe(row));
  }),
);

// ── redemption lookup + confirm ───────────────────────────────────────────────────────────────

const byShopStaff = (req: Request) => `s${req.shop?.sub ?? req.ip}`;
const scanLimit = limiter({ windowMs: 60_000, limit: 60, key: byShopStaff });

async function resolveOr404(input: string): Promise<string> {
  const token = input.length <= 64 ? await resolveToken(getPool(), input) : null;
  if (!token) throw notFound('REDEEM_NOT_FOUND');
  return token;
}

shopRouter.get(
  '/shop/redemptions/:token',
  ...shopSession,
  scanLimit,
  ah(async (req, res) => {
    const token = await resolveOr404(String(req.params.token));
    const r = (await byToken(getPool(), token))!;
    const at = now();
    assertUsable(r, at);
    const user = await one<{ nickname: string }>(getPool(), 'SELECT nickname FROM users WHERE id = ?', [r.user_id]);
    const rate = rateOf(r);
    const gp = Number(r.gp_used);
    const maxBaht = r.kind === 'discount' ? gpToBaht(gp, rate) : null;
    let reward: ShopRedemptionView['reward'] = null;
    if (r.reward_id) {
      const w = await one<{ stock: number | null }>(getPool(), 'SELECT stock FROM rewards WHERE id = ?', [r.reward_id]);
      reward = {
        id: Number(r.reward_id),
        name: i18n(r.reward_th, r.reward_en, r.reward_zh),
        stock: w?.stock == null ? null : Number(w.stock),
        kind: r.reward_kind ?? null,
      };
    }
    const out: ShopRedemptionView = {
      token: r.token,
      short_code: shortCodeOf(r.token),
      kind: r.kind,
      status: 'issued',
      nickname: user?.nickname ?? '',
      gp,
      max_baht: maxBaht,
      min_bill_for_full: maxBaht == null ? null : Math.ceil((maxBaht * 100) / rate.max_bill_pct),
      max_percent_of_bill: rate.max_bill_pct,
      min_gp: r.kind === 'discount' ? rate.min_gp : null,
      rate: { gp: rate.gp, baht: rate.baht },
      reward,
      expires_at: new Date(r.expires_at).toISOString(),
      seconds_left: Math.max(0, Math.floor((new Date(r.expires_at).getTime() - at.getTime()) / 1000)),
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

const money = z
  .number()
  .positive()
  .max(9_999_999)
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'at most 2 decimals');
const confirmBody = z.object({
  bill_amount: money.optional(),
  discount_baht: z.number().int().min(1).max(9_999_999).optional(),
});

shopRouter.post(
  '/shop/redemptions/:token/confirm',
  ...shopSession,
  scanLimit,
  ah(async (req, res) => {
    const body = parse(confirmBody, req.body ?? {});
    const token = await resolveOr404(String(req.params.token));
    const at = now();
    const shopId = req.shop!.shop;
    const staffId = req.shop!.sub;
    const s = await settings();
    const result = await tx(
      (conn) =>
        confirmRedemption(
          conn,
          token,
          { shopId, staffId, billAmount: body.bill_amount, discountBaht: body.discount_baht, via: 'shop' },
          s,
          at,
        ),
      'READ COMMITTED',
    );
    const r = (await byToken(getPool(), token))!;
    const user = await one<{ nickname: string }>(getPool(), 'SELECT nickname FROM users WHERE id = ?', [r.user_id]);
    const bal = await one<{ b: number }>(
      getPool(),
      'SELECT COALESCE(SUM(delta),0) AS b FROM gp_ledger WHERE user_id = ?',
      [result.userId],
    );
    void notifyRedemption(token, { gp_balance: Number(bal?.b ?? 0) });
    const out: ShopConfirmResponse = {
      token,
      status: 'redeemed',
      kind: r.kind,
      nickname: user?.nickname ?? '',
      gp_used: result.gpUsed,
      gp_returned: result.gpReserved - result.gpUsed,
      discount_baht: result.discountBaht,
      bill_amount: result.billAmount,
      pay_amount:
        result.billAmount == null || result.discountBaht == null
          ? null
          : Math.round((result.billAmount - result.discountBaht) * 100) / 100,
      reward: r.reward_id ? { id: Number(r.reward_id), name: i18n(r.reward_th, r.reward_en, r.reward_zh) } : null,
      redeemed_at: new Date(r.redeemed_at!).toISOString(),
    };
    res.json(out);
  }),
);

// ── history + CSV ─────────────────────────────────────────────────────────────────────────────

const historyQuery = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

async function history(shopId: number, date: string | undefined): Promise<ShopHistoryResponse> {
  const s = await settings();
  const day = date ?? today(s);
  const zone = tz(s);
  const from = zonedTimeToUtc(day, '00:00', zone);
  if (Number.isNaN(from.getTime())) throw bad('VALIDATION', 'bad date');
  const to = new Date(from.getTime() + 24 * 3600_000);
  const db = getPool();
  const shop = await one<any>(db, `SELECT ${SHOP_VIEW_COLS} FROM shops WHERE id = ?`, [shopId]);
  const rows = await q<any>(
    db,
    `SELECT r.token, r.redeemed_at, r.kind, r.bill_amount, r.gp_used, r.discount_baht, u.nickname, w.name_th AS reward_name, ss.display_name AS staff_name
     FROM redemptions r JOIN users u ON u.id = r.user_id LEFT JOIN rewards w ON w.id = r.reward_id LEFT JOIN shop_staff ss ON ss.id = r.shop_staff_id
     WHERE r.shop_id = ? AND r.status = 'redeemed' AND r.redeemed_at >= ? AND r.redeemed_at < ?
     ORDER BY r.redeemed_at DESC, r.id DESC`,
    [shopId, from, to],
  );
  const out: ShopHistoryRow[] = rows.map((x) => ({
    code: shortCodeOf(x.token),
    redeemed_at: new Date(x.redeemed_at).toISOString(),
    nickname: x.nickname,
    kind: x.kind,
    bill_amount: x.bill_amount == null ? null : Number(x.bill_amount),
    gp_used: Number(x.gp_used),
    discount_baht: x.discount_baht == null ? null : Number(x.discount_baht),
    reward_name: x.reward_name ?? null,
    staff_name: x.staff_name ?? '',
  }));
  const sum = (f: (r: ShopHistoryRow) => number | null) =>
    Math.round(out.reduce((a, r) => a + (f(r) ?? 0), 0) * 100) / 100;
  return {
    date: day,
    shop: toShopView(shop),
    rows: out,
    totals: {
      count: out.length,
      gp_used: sum((r) => r.gp_used),
      discount_baht: sum((r) => r.discount_baht),
      bill_amount: sum((r) => r.bill_amount),
      items: out.filter((r) => r.kind === 'item').length,
    },
  };
}

shopRouter.get(
  '/shop/history',
  ...shopSession,
  ah(async (req, res) => {
    const { date } = parse(historyQuery, req.query);
    res.set('Cache-Control', 'no-store');
    res.json(await history(req.shop!.shop, date));
  }),
);

/** UTF-8 byte order mark: Excel opens the Thai text correctly only with it. */
const BOM = String.fromCharCode(0xfeff);

/** One CSV cell: quoted, and a leading = + - @ is defused so Excel never runs user text (nicknames) as a formula. */
export function csvCell(v: unknown): string {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

shopRouter.get(
  '/shop/history.csv',
  ...shopSession,
  ah(async (req, res) => {
    const { date } = parse(historyQuery, req.query);
    const h = await history(req.shop!.shop, date);
    const zone = tz(await settings());
    const time = (iso: string) =>
      new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false }).format(
        new Date(iso),
      );
    const head = [
      'วันที่',
      'เวลา',
      'รหัส',
      'ชื่อเล่นลูกค้า',
      'ประเภท',
      'ของรางวัล',
      'ยอดบิล (บาท)',
      'ส่วนลด (บาท)',
      'GP ที่หัก',
      'พนักงาน',
    ];
    const lines = [head.map(csvCell).join(',')];
    for (const r of h.rows) {
      lines.push(
        [
          h.date,
          time(r.redeemed_at),
          r.code,
          r.nickname,
          r.kind === 'discount' ? 'ส่วนลด' : 'ของรางวัล',
          r.reward_name ?? '',
          r.bill_amount ?? '',
          r.discount_baht ?? '',
          r.gp_used,
          r.staff_name,
        ]
          .map(csvCell)
          .join(','),
      );
    }
    lines.push(
      [
        'รวม',
        '',
        '',
        `${h.totals.count} รายการ`,
        '',
        '',
        h.totals.bill_amount,
        h.totals.discount_baht,
        h.totals.gp_used,
        '',
      ]
        .map(csvCell)
        .join(','),
    );
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="shop-${h.shop.id}-${h.date}.csv"`);
    res.set('Cache-Control', 'no-store');
    res.send(BOM + lines.join('\r\n') + '\r\n');
  }),
);
