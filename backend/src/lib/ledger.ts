// Every GP change is one row in gp_ledger, written in the same transaction as the event that caused it.
// The ledger is never updated or deleted; balance = SUM(delta).
import type { PoolConnection } from 'mysql2/promise';
import { exec, one, type Db } from '../db';

export type LedgerReason =
  | 'checkin'
  | 'play'
  | 'explore'
  | 'quiz'
  | 'scan'
  | 'complete_bonus'
  | 'set_bonus'
  | 'perfect_bonus'
  | 'duel'
  | 'redeem'
  | 'refund_redeem'
  | 'staff_adjust'
  | 'expire'
  | 'review';

export interface LedgerEntry {
  userId: number;
  delta: number;
  reason: LedgerReason;
  refType?: string | null;
  refId?: number | null;
  seasonId?: number | null;
  staffId?: number | null;
  note?: string | null;
}

/** Must be called with the transaction's connection (never the pool) so it commits with its cause. */
export async function addGp(conn: PoolConnection, e: LedgerEntry): Promise<number> {
  if (!Number.isInteger(e.delta)) throw new Error('GP delta must be an integer');
  if (e.delta === 0) return 0;
  const r = await exec(
    conn,
    `INSERT INTO gp_ledger (user_id, delta, reason, ref_type, ref_id, season_id, staff_id, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      e.userId,
      e.delta,
      e.reason,
      e.refType ?? null,
      e.refId ?? null,
      e.seasonId ?? null,
      e.staffId ?? null,
      e.note ?? null,
    ],
  );
  return r.insertId;
}

export async function balance(db: Db, userId: number): Promise<number> {
  const r = await one<{ b: number | null }>(db, 'SELECT COALESCE(SUM(delta),0) AS b FROM gp_ledger WHERE user_id = ?', [
    userId,
  ]);
  return Number(r?.b ?? 0);
}

/** Lock the user's row so two GP spends cannot race (balance read + insert in one transaction). */
export async function lockUser(conn: PoolConnection, userId: number) {
  await exec(conn, 'SELECT id FROM users WHERE id = ? FOR UPDATE', [userId]);
}

/** GP already given for a reason in a scope (e.g. checkin GP for a run). */
export async function sumFor(db: Db, userId: number, reason: LedgerReason, where = '', params: any[] = []) {
  const r = await one<{ s: number | null }>(
    db,
    `SELECT COALESCE(SUM(delta),0) AS s FROM gp_ledger WHERE user_id = ? AND reason = ? ${where}`,
    [userId, reason, ...params],
  );
  return Number(r?.s ?? 0);
}
