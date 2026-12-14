// Runs: one paid play-through, valid until park close of the purchase day (03 §2).
// A player has at most one usable run at a time: status active/completed and valid_until still ahead.
import type { PoolConnection } from 'mysql2/promise';
import type { Mode, RunStatus, RunView } from '@bcq/shared';
import { exec, one, q, type Db } from '../../db';
import { conflict } from '../../lib/errors';

export interface RunRow {
  id: number;
  user_id: number;
  order_id: number;
  group_id: number | null;
  season_id: number;
  play_mode: Mode;
  play_date: string;
  valid_until: Date;
  run_score: number;
  status: RunStatus;
}

const RUN_COLS =
  "id, user_id, order_id, group_id, season_id, play_mode, DATE_FORMAT(play_date, '%Y-%m-%d') AS play_date, valid_until, run_score, status";

/**
 * The player's usable run (active or completed, before valid_until). Normally there is one; a second only comes from a
 * duplicate payment, which AdminFinance lists for a refund: the run already played (check-ins) wins, else the first one.
 */
export async function usableRun(db: Db, userId: number, at: Date): Promise<RunRow | null> {
  return one<RunRow>(
    db,
    `SELECT ${RUN_COLS} FROM runs r
      WHERE user_id = ? AND status IN ('active','completed') AND valid_until > ?
      ORDER BY EXISTS (SELECT 1 FROM checkins c WHERE c.run_id = r.id) DESC, id ASC LIMIT 1`,
    [userId, at],
  );
}

/**
 * Season for a new run: the live season covering `at`; if none is live yet (the seed ships season 1 as
 * draft), a draft season covering `at`. null = no season, nothing can be sold.
 */
export async function seasonFor(db: Db, at: Date): Promise<number | null> {
  const r = await one<{ id: number }>(
    db,
    // a draft counts only while no season was ever published (fresh seed / dev); once one went live, an
    // unpublished draft (e.g. next season being prepared in AdminCards) is never sold
    `SELECT id FROM seasons WHERE starts_at <= ? AND ends_at >= ?
        AND (status = 'live' OR (status = 'draft' AND NOT EXISTS (SELECT 1 FROM seasons s2 WHERE s2.status IN ('live', 'ended'))))
      ORDER BY (status = 'live') DESC, starts_at DESC LIMIT 1`,
    [at, at],
  );
  return r ? Number(r.id) : null;
}

export async function requireSeason(db: Db, at: Date): Promise<number> {
  const s = await seasonFor(db, at);
  if (s == null) throw conflict('NO_SEASON', 'No season is open');
  return s;
}

export async function createRun(
  conn: PoolConnection,
  r: { userId: number; orderId: number; groupId: number | null; seasonId: number; mode: Mode; playDate: string; validUntil: Date; startedAt: Date },
): Promise<number> {
  const res = await exec(
    conn,
    `INSERT INTO runs (user_id, order_id, group_id, season_id, play_mode, play_date, started_at, valid_until, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    [r.userId, r.orderId, r.groupId, r.seasonId, r.mode, r.playDate, r.startedAt, r.validUntil],
  );
  return res.insertId;
}

/**
 * Stations passed per run = distinct stations with a play (every play gives a card, even step 0).
 * Plays voided by staff do not count.
 */
export async function stationsDone(db: Db, runIds: number[]): Promise<Map<number, number>> {
  const out = new Map<number, number>();
  if (!runIds.length) return out;
  const rows = await q<{ run_id: number; n: number }>(
    db,
    `SELECT run_id, COUNT(DISTINCT station_id) AS n FROM plays
      WHERE run_id IN (?) AND station_id IS NOT NULL AND review_status <> 'voided'
      GROUP BY run_id`,
    [runIds],
  );
  for (const r of rows) out.set(Number(r.run_id), Number(r.n));
  return out;
}

export async function stationsTotal(db: Db): Promise<number> {
  const r = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM stations');
  return Number(r?.n ?? 10);
}

export async function toRunView(db: Db, r: RunRow): Promise<RunView> {
  const done = await stationsDone(db, [Number(r.id)]);
  return {
    id: Number(r.id),
    mode: r.play_mode,
    status: r.status,
    play_date: r.play_date,
    valid_until: new Date(r.valid_until).toISOString(),
    run_score: Number(r.run_score),
    group_id: r.group_id == null ? null : Number(r.group_id),
    stations_done: done.get(Number(r.id)) ?? 0,
    stations_total: await stationsTotal(db),
  };
}

/** Runs past valid_until stop being playable (cards and GP stay). Returns how many changed. */
export async function expireRuns(db: Db, at: Date, userId?: number): Promise<number> {
  const r = await exec(
    db,
    `UPDATE runs SET status = 'expired'
      WHERE status IN ('active','completed') AND valid_until <= ?${userId ? ' AND user_id = ?' : ''}`,
    userId ? [at, userId] : [at],
  );
  return r.affectedRows;
}

/**
 * The player's usable run for check-ins and station content (04 §10: checked on every check-in).
 * 409 RUN_EXPIRED when the newest run has expired (park closed), 409 NO_RUN when there is none (or it was refunded).
 */
export async function requireUsableRun(db: Db, userId: number, at: Date): Promise<RunRow> {
  await expireRuns(db, at, userId);
  const run = await usableRun(db, userId, at);
  if (run) return run;
  const last = await one<{ status: RunStatus }>(db, 'SELECT status FROM runs WHERE user_id = ? ORDER BY id DESC LIMIT 1', [userId]);
  if (last?.status === 'expired') throw conflict('RUN_EXPIRED', 'The run has expired');
  throw conflict('NO_RUN', 'No active run');
}
