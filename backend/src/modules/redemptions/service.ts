// Redemptions (04 §8, 03 §7): the player makes a single-use QR that reserves GP; the shop confirms it and the GP is
// deducted (gp_ledger 'redeem') in the same transaction. Cards are never touched.
import { randomBytes, randomInt } from 'node:crypto';
import type { PoolConnection } from 'mysql2/promise';
import type {
  GpRate,
  I18nText,
  RedeemSettings,
  RedemptionHistoryItem,
  RedemptionStatus,
  RedemptionStatusCode,
  RewardKind,
  Settings,
  WallpaperRedemptionRequest,
  WallpaperRedemptionResponse,
  OwnedWallpaper,
} from '@bcq/shared';
import { bahtToGp, checkDiscountRequest, discountAllowedForBill, discountOn, gpToBaht } from '@bcq/shared';
import { exec, json, one, q, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { AppError, bad, conflict, notFound } from '../../lib/errors';
import { addGp, balance, lockUser } from '../../lib/ledger';
import { addMinutes } from '../../lib/time';
import { checkTreeIssue, lockPhone, takeTree } from '../trees/service';

// ── settings ────────────────────────────────────────────────────────────────────────────────

/** Redeem settings with safe fallbacks for keys an older settings row may lack (values from 04 §8). */
export function redeemSettings(s: Settings): RedeemSettings {
  const r: Partial<RedeemSettings> = s.redeem ?? {};
  return {
    min_gp: Number(r.min_gp ?? 500),
    step_gp: Number(r.step_gp ?? 100),
    max_bill_pct: Number(r.max_bill_pct ?? 50),
    token_minutes: Number(r.token_minutes ?? 5),
  };
}

export function gpRate(s: Settings): GpRate {
  return { gp: Number(s.gp_rate?.gp ?? 100), baht: Number(s.gp_rate?.baht ?? 2) };
}

/** What a QR was made with (rate_at_redeem column): the rate is fixed for the QR's life. */
export interface RateSnapshot {
  gp: number;
  baht: number;
  min_gp: number;
  step_gp: number;
  max_bill_pct: number;
  /** GP the player asked for (discount) or the item's price when the QR was made */
  gp_requested: number;
}

// ── tokens ──────────────────────────────────────────────────────────────────────────────────

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const SHORT_CODE_LEN = 8;

/** 43-char token (fits CHAR(43)): 8 Crockford base32 chars (the hand-typed short code) + 35 base64url chars. */
export function redeemToken(): string {
  let head = '';
  for (let i = 0; i < SHORT_CODE_LEN; i++) head += CROCKFORD[randomInt(32)];
  return (
    head +
    randomBytes(27)
      .toString('base64url')
      .slice(0, 43 - SHORT_CODE_LEN)
  );
}

export const shortCodeOf = (token: string) => token.slice(0, SHORT_CODE_LEN).toUpperCase();

/** Hand-typed code → canonical short code (dashes/spaces dropped, I/L → 1, O → 0), or null when not one. */
export function normalizeShortCode(input: string): string | null {
  const c = input.replace(/[\s-]/g, '').toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0');
  return c.length === SHORT_CODE_LEN && [...c].every((ch) => CROCKFORD.includes(ch)) ? c : null;
}

// ── rows ────────────────────────────────────────────────────────────────────────────────────

export interface RedemptionRow {
  id: number;
  user_id: number;
  kind: 'discount' | 'item';
  reward_id: number | null;
  gp_used: number;
  discount_baht: number | null;
  bill_amount: number | null;
  rate_at_redeem: unknown;
  token: string;
  expires_at: Date;
  status: RedemptionStatusCode;
  shop_id: number | null;
  shop_staff_id: number | null;
  redeemed_at: Date | null;
  created_at: Date;
  // joined
  reward_th?: string | null;
  reward_en?: string | null;
  reward_zh?: string | null;
  reward_kind?: RewardKind | null;
  shop_th?: string | null;
  shop_en?: string | null;
  shop_zh?: string | null;
}

const SELECT_JOINED = `SELECT r.*, w.name_th AS reward_th, w.name_en AS reward_en, w.name_zh AS reward_zh,
  w.kind AS reward_kind, s.name_th AS shop_th, s.name_en AS shop_en, s.name_zh AS shop_zh
  FROM redemptions r LEFT JOIN rewards w ON w.id = r.reward_id LEFT JOIN shops s ON s.id = r.shop_id`;

export function i18n(
  th: string | null | undefined,
  en: string | null | undefined,
  zh: string | null | undefined,
): I18nText {
  const out: I18nText = {};
  if (th) out.th = th;
  if (en) out.en = en;
  if (zh) out.zh = zh;
  return out;
}

export function rateOf(r: RedemptionRow): RateSnapshot {
  const v = json<Partial<RateSnapshot>>(r.rate_at_redeem, {});
  return {
    gp: Number(v.gp ?? 100),
    baht: Number(v.baht ?? 2),
    min_gp: Number(v.min_gp ?? 500),
    step_gp: Number(v.step_gp ?? 100),
    max_bill_pct: Number(v.max_bill_pct ?? 50),
    gp_requested: Number(v.gp_requested ?? r.gp_used),
  };
}

/** issued but past expires_at counts as expired even before the minute job flips it. */
export function effectiveStatus(r: Pick<RedemptionRow, 'status' | 'expires_at'>, at: Date): RedemptionStatusCode {
  return r.status === 'issued' && new Date(r.expires_at).getTime() <= at.getTime() ? 'expired' : r.status;
}

const iso = (d: Date | string | null) => (d == null ? null : new Date(d).toISOString());

export function statusView(r: RedemptionRow, at: Date): RedemptionStatus {
  const st = effectiveStatus(r, at);
  const rate = rateOf(r);
  return {
    token: r.token,
    short_code: shortCodeOf(r.token),
    status: st,
    kind: r.kind,
    gp: Number(r.gp_used),
    baht:
      r.kind === 'discount' ? (st === 'redeemed' ? Number(r.discount_baht) : gpToBaht(Number(r.gp_used), rate)) : null,
    reward: r.reward_id
      ? { id: Number(r.reward_id), name: i18n(r.reward_th, r.reward_en, r.reward_zh), kind: r.reward_kind ?? null }
      : null,
    expires_at: iso(r.expires_at)!,
    redeemed_at: iso(r.redeemed_at),
    shop: r.shop_id ? { id: Number(r.shop_id), name: i18n(r.shop_th, r.shop_en, r.shop_zh) } : null,
    bill_amount: r.bill_amount == null ? null : Number(r.bill_amount),
  };
}

export function historyItem(r: RedemptionRow, at: Date): RedemptionHistoryItem {
  const v = statusView(r, at);
  return {
    token: v.token,
    short_code: v.short_code,
    kind: v.kind,
    status: v.status,
    gp: v.gp,
    baht: v.baht,
    reward: v.reward,
    shop: v.shop,
    created_at: iso(r.created_at)!,
    redeemed_at: v.redeemed_at,
  };
}

export async function byToken(db: Db, token: string): Promise<RedemptionRow | null> {
  return one<RedemptionRow>(db, `${SELECT_JOINED} WHERE r.token = ?`, [token]);
}

/**
 * Full token (QR) or hand-typed short code → the full token, or null. A short code matches the start of the
 * token; an issued QR wins over older ones in the (very unlikely) case two share a prefix.
 */
export async function resolveToken(db: Db, input: string): Promise<string | null> {
  const raw = input.trim();
  if (/^[A-Za-z0-9_-]{43}$/.test(raw)) {
    const r = await one<{ token: string }>(db, 'SELECT token FROM redemptions WHERE token = ?', [raw]);
    return r?.token ?? null;
  }
  const code = normalizeShortCode(raw);
  if (!code) return null;
  // the code has only [0-9A-Z], so it is safe inside LIKE
  const r = await one<{ token: string }>(
    db,
    "SELECT token FROM redemptions WHERE token LIKE ? ORDER BY (status = 'issued') DESC, id DESC LIMIT 1",
    [`${code}%`],
  );
  return r?.token ?? null;
}

/** GP held by the player's issued QRs that have not expired at `at`. */
export async function reservedGp(db: Db, userId: number, at: Date): Promise<number> {
  const r = await one<{ s: number | null }>(
    db,
    "SELECT COALESCE(SUM(gp_used),0) AS s FROM redemptions WHERE user_id = ? AND status = 'issued' AND expires_at > ?",
    [userId, at],
  );
  return Number(r?.s ?? 0);
}

export async function pendingFor(db: Db, userId: number, at: Date): Promise<RedemptionRow[]> {
  return q<RedemptionRow>(
    db,
    `${SELECT_JOINED} WHERE r.user_id = ? AND r.status = 'issued' AND r.expires_at > ? ORDER BY r.id DESC`,
    [userId, at],
  );
}

export async function recentFor(db: Db, userId: number, limit = 10): Promise<RedemptionRow[]> {
  return q<RedemptionRow>(
    db,
    `${SELECT_JOINED} WHERE r.user_id = ? AND r.status = 'redeemed' ORDER BY r.redeemed_at DESC, r.id DESC LIMIT ?`,
    [userId, limit],
  );
}

// ── create (player) ─────────────────────────────────────────────────────────────────────────

function snapshot(s: Settings, gp: number): RateSnapshot {
  const rules = redeemSettings(s);
  return {
    ...gpRate(s),
    min_gp: rules.min_gp,
    step_gp: rules.step_gp,
    max_bill_pct: rules.max_bill_pct,
    gp_requested: gp,
  };
}

async function rewardKindOf(conn: PoolConnection, rewardId: number): Promise<RewardKind | null> {
  const r = await one<{ kind: RewardKind | null }>(conn, 'SELECT kind FROM rewards WHERE id = ?', [rewardId]);
  return r?.kind ?? null;
}

async function rewardKind(conn: PoolConnection, rewardId: number): Promise<RewardKind | null> {
  const r = await one<{ kind: RewardKind | null }>(
    conn,
    'SELECT kind FROM rewards WHERE id = ? AND deleted_at IS NULL',
    [rewardId],
  );
  return r?.kind ?? null;
}

export type CreateInput = { kind: 'discount'; gp: number } | { kind: 'item'; reward_id: number };

/** Reserve GP for a new QR (nothing is deducted). Runs inside the caller's transaction. */
export async function createRedemption(
  conn: PoolConnection,
  userId: number,
  input: CreateInput,
  s: Settings,
  at: Date,
) {
  const rules = redeemSettings(s);
  const rate = gpRate(s);
  const tree = input.kind === 'item' && (await rewardKind(conn, input.reward_id)) === 'tree';
  if (tree) await lockPhone(conn, userId);
  // the user row lock serialises this with other QRs and with a shop confirm for the same player
  await lockUser(conn, userId);
  const available = (await balance(conn, userId)) - (await reservedGp(conn, userId, at));

  let gp: number;
  let rewardId: number | null = null;
  let treeDay: string | null = null;
  let minutes = rules.token_minutes;
  if (input.kind === 'item' && tree) {
    const t = await checkTreeIssue(conn, userId, input.reward_id, s, at, available);
    gp = t.price;
    rewardId = t.rewardId;
    treeDay = t.day;
    minutes = t.minutes;
  } else if (input.kind === 'discount') {
    if (!discountOn(s)) throw conflict('DISCOUNT_OFF');
    const chk = checkDiscountRequest(input.gp, available, rules);
    if (!chk.ok)
      throw chk.code === 'GP_NOT_ENOUGH'
        ? conflict(chk.code, undefined, { available })
        : bad(chk.code, undefined, rules);
    if (gpToBaht(input.gp, rate) < 1) throw bad('REDEEM_MIN', undefined, rules);
    gp = input.gp;
  } else {
    const w = await one<{
      id: number;
      cost_gp: number;
      stock: number | null;
      active: number;
      kind: RewardKind | null;
    }>(conn, 'SELECT id, cost_gp, stock, active, kind FROM rewards WHERE id = ? AND deleted_at IS NULL', [
      input.reward_id,
    ]);
    if (!w || !Number(w.active) || w.kind === 'wallpaper' || w.kind === 'tree') throw notFound('REWARD_NOT_FOUND');
    if (w.stock != null && Number(w.stock) <= 0) throw conflict('REWARD_OUT_OF_STOCK');
    gp = Number(w.cost_gp);
    if (gp > available) throw conflict('GP_NOT_ENOUGH', undefined, { available });
    rewardId = Number(w.id);
  }

  const snap = snapshot(s, gp);
  const expires = addMinutes(at, minutes);
  // a token clash is practically impossible; retry once on the unique key anyway
  for (let attempt = 0; ; attempt++) {
    const token = redeemToken();
    try {
      const r = await exec(
        conn,
        `INSERT INTO redemptions (user_id, kind, reward_id, gp_used, rate_at_redeem, token, expires_at, status, tree_day, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'issued', ?, ?)`,
        [userId, input.kind, rewardId, gp, JSON.stringify(snap), token, expires, treeDay, at],
      );
      return { id: r.insertId, token };
    } catch (e: any) {
      if (e?.code !== 'ER_DUP_ENTRY' || attempt >= 2) throw e;
    }
  }
}

const OWNED_WALLPAPERS = `SELECT r.id, r.reward_id, r.redeemed_at, r.gp_used, r.file_url, w.name_th, w.name_en, w.name_zh,
  IF(w.file_url = r.file_url, w.image_url, NULL) AS image
  FROM redemptions r JOIN rewards w ON w.id = r.reward_id
  WHERE r.user_id = ? AND r.status = 'redeemed' AND r.file_url IS NOT NULL`;

interface WallpaperRow {
  id: number;
  reward_id: number;
  redeemed_at: Date;
  gp_used: number;
  file_url: string;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  image: string | null;
}

const ownedView = (r: WallpaperRow): OwnedWallpaper => ({
  id: Number(r.id),
  reward_id: Number(r.reward_id),
  name: i18n(r.name_th, r.name_en, r.name_zh),
  image: r.image ?? null,
  redeemed_at: iso(r.redeemed_at)!,
});

export async function wallpapersOf(db: Db, userId: number, limit = 100): Promise<OwnedWallpaper[]> {
  const rows = await q<WallpaperRow>(db, `${OWNED_WALLPAPERS} ORDER BY r.id DESC LIMIT ?`, [userId, limit]);
  return rows.map(ownedView);
}

export async function ownedWallpaperFile(db: Db, userId: number, id: number): Promise<string> {
  const r = await one<WallpaperRow>(db, `${OWNED_WALLPAPERS} AND r.id = ?`, [userId, id]);
  if (!r) throw notFound('REDEEM_NOT_FOUND');
  return r.file_url;
}

export async function redeemWallpaper(
  conn: PoolConnection,
  userId: number,
  input: WallpaperRedemptionRequest,
  s: Settings,
  at: Date,
): Promise<{ created: boolean; view: WallpaperRedemptionResponse }> {
  const w = await one<{
    id: number;
    cost_gp: number;
    stock: number | null;
    active: number;
    kind: RewardKind | null;
    file_url: string | null;
  }>(
    conn,
    'SELECT id, cost_gp, stock, active, kind, file_url FROM rewards WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
    [input.reward_id],
  );
  if (!w || !w.file_url) throw notFound('REWARD_NOT_FOUND');
  await lockUser(conn, userId);

  const same = await one<WallpaperRow>(conn, `${OWNED_WALLPAPERS} AND r.reward_id = ? AND r.file_url = ? LIMIT 1`, [
    userId,
    w.id,
    w.file_url,
  ]);
  const bal = await balance(conn, userId);
  if (same) return { created: false, view: { ...ownedView(same), gp: Number(same.gp_used), gp_balance: bal } };

  if (!Number(w.active) || w.kind !== 'wallpaper') throw notFound('REWARD_NOT_FOUND');
  const gp = Number(w.cost_gp);
  if (input.cost_gp !== undefined && input.cost_gp !== gp) throw conflict('REWARD_CHANGED', undefined, { cost_gp: gp });
  if (w.stock != null && Number(w.stock) <= 0) throw conflict('REWARD_OUT_OF_STOCK');
  const available = bal - (await reservedGp(conn, userId, at));
  if (gp > available) throw conflict('GP_NOT_ENOUGH', undefined, { available });

  const r = await exec(
    conn,
    `INSERT INTO redemptions
       (user_id, kind, reward_id, file_url, gp_used, rate_at_redeem, token, expires_at, status, redeemed_at, created_at)
     VALUES (?, 'item', ?, ?, ?, ?, ?, ?, 'redeemed', ?, ?)`,
    [userId, w.id, w.file_url, gp, JSON.stringify(snapshot(s, gp)), redeemToken(), at, at, at],
  );
  const id = Number(r.insertId);
  if (w.stock != null) await exec(conn, 'UPDATE rewards SET stock = stock - 1 WHERE id = ?', [w.id]);
  await addGp(conn, { userId, delta: -gp, reason: 'redeem', refType: 'redemption', refId: id });
  await audit(conn, {
    actorType: 'player',
    actorId: userId,
    action: 'redeem_wallpaper',
    target: `redemption:${id}`,
    payload: { reward_id: Number(w.id), gp_used: gp },
  });
  const made = (await one<WallpaperRow>(conn, `${OWNED_WALLPAPERS} AND r.id = ?`, [userId, id]))!;
  return { created: true, view: { ...ownedView(made), gp, gp_balance: bal - gp } };
}

// ── cancel (player) ─────────────────────────────────────────────────────────────────────────

export async function cancelRedemption(conn: PoolConnection, userId: number, token: string, at: Date) {
  const r = await one<RedemptionRow>(conn, 'SELECT * FROM redemptions WHERE token = ? FOR UPDATE', [token]);
  if (!r || Number(r.user_id) !== userId) throw notFound('REDEEM_NOT_FOUND');
  assertUsable(r, at);
  await exec(conn, "UPDATE redemptions SET status = 'cancelled' WHERE id = ?", [r.id]);
}

/** ShopError codes (07): used / cancelled / expired. */
export function assertUsable(r: Pick<RedemptionRow, 'status' | 'expires_at'>, at: Date) {
  const st = effectiveStatus(r, at);
  if (st === 'redeemed') throw conflict('REDEEM_USED');
  if (st === 'cancelled') throw conflict('REDEEM_CANCELLED');
  if (st === 'expired') throw new AppError('REDEEM_EXPIRED', 410);
}

// ── confirm (shop) ──────────────────────────────────────────────────────────────────────────

export interface ConfirmInput {
  shopId: number | null;
  staffId: number | null;
  billAmount?: number;
  discountBaht?: number;
  via?: 'shop' | 'claim';
  ip?: string | null;
  ua?: string | null;
}

export interface ConfirmResult {
  id: number;
  userId: number;
  gpUsed: number;
  gpReserved: number;
  discountBaht: number | null;
  billAmount: number | null;
}

/**
 * One transaction (04 §8): lock the QR → check it → (discount: check the bill / item: take one from stock)
 * → ledger −GP → mark redeemed with shop, staff and bill. The rate is the one fixed on the QR (rate_at_redeem).
 */
export async function confirmRedemption(
  conn: PoolConnection,
  token: string,
  input: ConfirmInput,
  s: Settings,
  at: Date,
): Promise<ConfirmResult> {
  const r = await one<RedemptionRow & { tree_day_text: string | null }>(
    conn,
    "SELECT *, DATE_FORMAT(tree_day, '%Y-%m-%d') AS tree_day_text FROM redemptions WHERE token = ? FOR UPDATE",
    [token],
  );
  if (!r) throw notFound('REDEEM_NOT_FOUND');
  const tree = r.reward_id != null && (await rewardKindOf(conn, Number(r.reward_id))) === 'tree';
  const claim = input.via === 'claim';
  if (claim && !tree) throw notFound('REDEEM_NOT_FOUND');
  assertUsable(r, at);
  const rate = rateOf(r);
  const reserved = Number(r.gp_used);
  const userId = Number(r.user_id);

  let gpUsed: number;
  let discountBaht: number | null = null;
  let bill: number | null = null;
  if (r.kind === 'discount') {
    if (input.billAmount == null) throw bad('VALIDATION', 'bill_amount is required for a discount');
    bill = input.billAmount;
    const maxBaht = gpToBaht(reserved, rate);
    const baht = input.discountBaht ?? maxBaht;
    if (baht > maxBaht) throw bad('REDEEM_BAHT_TOO_HIGH', undefined, { max_baht: maxBaht });
    if (!discountAllowedForBill(baht, bill, rate.max_bill_pct)) {
      throw bad('REDEEM_OVER_BILL', undefined, {
        max_baht: Math.min(maxBaht, Math.floor((bill * rate.max_bill_pct) / 100)),
        max_percent_of_bill: rate.max_bill_pct,
      });
    }
    gpUsed = bahtToGp(baht, rate);
    // a smaller discount than the QR still has to meet the minimum exchange (04 §8: แลกขั้นต่ำ 500 GP)
    if (gpUsed < rate.min_gp)
      throw bad('REDEEM_MIN', undefined, { min_gp: rate.min_gp, min_baht: gpToBaht(rate.min_gp, rate) });
    discountBaht = baht;
  } else if (tree) {
    gpUsed = reserved;
    await lockUser(conn, userId);
    if (!r.tree_day_text) throw conflict('TREE_SOLD_OUT_TODAY');
    await takeTree(conn, r.tree_day_text, s);
  } else {
    gpUsed = reserved;
    const upd = await exec(
      conn,
      'UPDATE rewards SET stock = stock - 1 WHERE id = ? AND active = 1 AND (stock IS NULL OR stock > 0)',
      [r.reward_id],
    );
    if (upd.affectedRows !== 1) throw conflict('REWARD_OUT_OF_STOCK');
  }

  await lockUser(conn, userId);
  const bal = await balance(conn, userId);
  if (bal < gpUsed) throw conflict('GP_NOT_ENOUGH', undefined, { available: bal });

  await addGp(conn, { userId, delta: -gpUsed, reason: 'redeem', refType: 'redemption', refId: Number(r.id) });
  await exec(
    conn,
    `UPDATE redemptions SET status = 'redeemed', gp_used = ?, discount_baht = ?, bill_amount = ?, shop_id = ?, shop_staff_id = ?, redeemed_at = ?
     WHERE id = ? AND status = 'issued'`,
    [gpUsed, discountBaht, bill, input.shopId, input.staffId, at, r.id],
  );
  if (claim) {
    await audit(conn, {
      actorType: 'system',
      action: 'tree_claim',
      target: `redemption:${r.id}`,
      payload: { ip: input.ip ?? null, ua: input.ua ?? null, gp_used: gpUsed, reward_id: r.reward_id },
    });
  } else {
    await audit(conn, {
      actorType: 'shop_staff',
      actorId: input.staffId,
      action: 'redeem_confirm',
      target: `redemption:${r.id}`,
      payload: {
        shop_id: input.shopId,
        kind: r.kind,
        gp_used: gpUsed,
        discount_baht: discountBaht,
        bill_amount: bill,
        reward_id: r.reward_id,
      },
    });
  }
  return { id: Number(r.id), userId, gpUsed, gpReserved: reserved, discountBaht, billAmount: bill };
}

// ── expiry (job) ────────────────────────────────────────────────────────────────────────────

/** issued QRs past expires_at → expired. Returns the rows flipped (for realtime notices). */
export async function expireDue(db: Db, at: Date): Promise<{ id: number; user_id: number; token: string }[]> {
  const due = await q<{ id: number; user_id: number; token: string }>(
    db,
    "SELECT id, user_id, token FROM redemptions WHERE status = 'issued' AND expires_at <= ? ORDER BY id LIMIT 1000",
    [at],
  );
  if (!due.length) return [];
  await exec(
    db,
    `UPDATE redemptions SET status = 'expired' WHERE status = 'issued' AND id IN (${due.map(() => '?').join(',')})`,
    due.map((d) => d.id),
  );
  return due;
}
