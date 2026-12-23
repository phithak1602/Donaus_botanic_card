import type { PoolConnection } from 'mysql2/promise';
import type { I18nText, Settings, TreeBlock, TreeView } from '@bcq/shared';
import { nextTreeDay, treeBlock, treeConfigOf, treeLeft } from '@bcq/shared';
import { exec, one, q, type Db } from '../../db';
import { conflict, notFound } from '../../lib/errors';
import { today } from '../../lib/time';

export interface TreeDayRow {
  day: string;
  quota: number;
  price_gp: number;
  given: number;
}

interface TreeReward {
  id: number;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
}

const DAY_COLS = "DATE_FORMAT(day, '%Y-%m-%d') AS day, quota, price_gp, given";

function dayRow(r: TreeDayRow): TreeDayRow {
  return { day: r.day, quota: Number(r.quota), price_gp: Number(r.price_gp), given: Number(r.given) };
}

function text(th: string | null, en: string | null, zh: string | null): I18nText {
  const out: I18nText = {};
  if (th) out.th = th;
  if (en) out.en = en;
  if (zh) out.zh = zh;
  return out;
}

async function lockTreeDay(conn: PoolConnection, day: string): Promise<TreeDayRow | null> {
  const r = await one<TreeDayRow>(conn, `SELECT ${DAY_COLS} FROM tree_days WHERE day = ? FOR UPDATE`, [day]);
  return r ? dayRow(r) : null;
}

export async function ensureTreeDay(conn: PoolConnection, s: Settings, at: Date): Promise<TreeDayRow | null> {
  const cfg = treeConfigOf(s);
  const day = today(s, at);
  if (!cfg.start_date || day < cfg.start_date) return null;
  const found = await lockTreeDay(conn, day);
  if (found) return found;
  const prev = await one<TreeDayRow>(
    conn,
    `SELECT ${DAY_COLS} FROM tree_days WHERE day < ? ORDER BY day DESC LIMIT 1 FOR UPDATE`,
    [day],
  );
  const sum = await one<{ s: number }>(conn, 'SELECT COALESCE(SUM(given), 0) AS s FROM tree_days WHERE day < ?', [day]);
  const last = prev ? dayRow(prev) : null;
  const live = last ? await liveTreeQrs(conn, last.day, at) : 0;
  const held = last ? { ...last, given: last.given + live } : null;
  const next = nextTreeDay(held, Number(sum?.s ?? 0) + live, cfg);
  await exec(
    conn,
    'INSERT INTO tree_days (day, quota, price_gp, given, created_at) VALUES (?, ?, ?, 0, ?) ON DUPLICATE KEY UPDATE day = day',
    [day, next.quota, next.price_gp, at],
  );
  return lockTreeDay(conn, day);
}

export async function liveTreeQrs(db: Db, day: string, at: Date): Promise<number> {
  const r = await one<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM redemptions WHERE tree_day = ? AND status = 'issued' AND expires_at > ?",
    [day, at],
  );
  return Number(r?.n ?? 0);
}

export async function phoneTreesToday(db: Db, userId: number, day: string, at: Date): Promise<number> {
  const r = await one<{ n: number }>(
    db,
    `SELECT COUNT(*) AS n FROM redemptions r JOIN users u ON u.id = r.user_id
      WHERE u.phone = (SELECT phone FROM users WHERE id = ?) AND r.tree_day = ?
        AND (r.status = 'redeemed' OR (r.status = 'issued' AND r.expires_at > ?))`,
    [userId, day, at],
  );
  return Number(r?.n ?? 0);
}

export async function lockPhone(conn: PoolConnection, userId: number): Promise<void> {
  await exec(conn, 'SELECT id FROM users WHERE phone = (SELECT phone FROM users WHERE id = ?) ORDER BY id FOR UPDATE', [
    userId,
  ]);
}

async function givenTotal(db: Db): Promise<number> {
  const r = await one<{ s: number }>(db, 'SELECT COALESCE(SUM(given), 0) AS s FROM tree_days');
  return Number(r?.s ?? 0);
}

async function reviewPending(db: Db, userId: number): Promise<boolean> {
  return !!(await one(db, "SELECT 1 AS x FROM plays WHERE user_id = ? AND review_status = 'pending' LIMIT 1", [
    userId,
  ]));
}

async function treeReward(db: Db, rewardId?: number): Promise<TreeReward | null> {
  return one<TreeReward>(
    db,
    `SELECT id, name_th, name_en, name_zh FROM rewards
      WHERE kind = 'tree' AND active = 1 AND deleted_at IS NULL${rewardId == null ? '' : ' AND id = ?'}
      ORDER BY id LIMIT 1`,
    rewardId == null ? [] : [rewardId],
  );
}

interface TreeState {
  left: number;
  givenTotal: number;
  block: TreeBlock | null;
}

async function treeState(
  conn: PoolConnection,
  userId: number,
  s: Settings,
  row: TreeDayRow,
  at: Date,
  available: number,
): Promise<TreeState> {
  const cfg = treeConfigOf(s);
  const left = treeLeft(row, await liveTreeQrs(conn, row.day, at));
  const total = await givenTotal(conn);
  const block = treeBlock({
    left,
    allGiven: total >= cfg.total,
    phoneUsedToday: await phoneTreesToday(conn, userId, row.day, at),
    perPhone: cfg.per_phone_per_day,
    reviewPending: await reviewPending(conn, userId),
    available,
    price: row.price_gp,
  });
  return { left, givenTotal: total, block };
}

export async function treeView(
  conn: PoolConnection,
  userId: number,
  s: Settings,
  at: Date,
  available: number,
): Promise<TreeView | null> {
  const cfg = treeConfigOf(s);
  if (!cfg.enabled) return null;
  const w = await treeReward(conn);
  if (!w) return null;
  const row = await ensureTreeDay(conn, s, at);
  if (!row) return null;
  const st = await treeState(conn, userId, s, row, at, available);
  return {
    reward_id: Number(w.id),
    name: text(w.name_th, w.name_en, w.name_zh),
    price_gp: row.price_gp,
    left_today: st.left,
    total: cfg.total,
    given_total: st.givenTotal,
    pickup: text(cfg.pickup.th, cfg.pickup.en, cfg.pickup.zh),
    block: st.block,
    missing_gp: st.block === 'GP_NOT_ENOUGH' ? Math.max(0, row.price_gp - available) : 0,
    qr_minutes: cfg.qr_minutes,
  };
}

export interface TreeIssue {
  rewardId: number;
  day: string;
  price: number;
  minutes: number;
}

export async function checkTreeIssue(
  conn: PoolConnection,
  userId: number,
  rewardId: number,
  s: Settings,
  at: Date,
  available: number,
): Promise<TreeIssue> {
  const cfg = treeConfigOf(s);
  const w = cfg.enabled ? await treeReward(conn, rewardId) : null;
  const row = w ? await ensureTreeDay(conn, s, at) : null;
  if (!w || !row) throw notFound('REWARD_NOT_FOUND');
  const st = await treeState(conn, userId, s, row, at, available);
  if (st.block === 'GP_NOT_ENOUGH') throw conflict(st.block, undefined, { available });
  if (st.block) throw conflict(st.block);
  return { rewardId: Number(w.id), day: row.day, price: row.price_gp, minutes: cfg.qr_minutes };
}

export async function takeTree(conn: PoolConnection, day: string, s: Settings): Promise<void> {
  const cfg = treeConfigOf(s);
  const rows = (await q<TreeDayRow>(conn, `SELECT ${DAY_COLS} FROM tree_days ORDER BY day FOR UPDATE`)).map(dayRow);
  const row = rows.find((r) => r.day === day);
  if (rows.reduce((n, r) => n + r.given, 0) >= cfg.total) throw conflict('TREE_ALL_GIVEN');
  if (!row || row.given >= row.quota) throw conflict('TREE_SOLD_OUT_TODAY');
  await exec(conn, 'UPDATE tree_days SET given = given + 1 WHERE day = ?', [day]);
}
