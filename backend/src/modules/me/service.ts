// The player's own runs (RunHistory) and profile numbers (Profile / RunHistory header).
import type { Mode, MyRunItem, MyStats, OrderKind, OrderStatus, RunStatus } from '@bcq/shared';
import { compareRows, rankBoard, type BoardRow } from '@bcq/shared';
import { one, q, type Db } from '../../db';
import { balance } from '../../lib/ledger';
import { speciesProgress } from '../cards/service';
import { stationsDone, stationsTotal } from '../runs/service';
import { contentSeason } from '../stations/content';

/** An order with money actually taken (a school invoice is not paid until paid_at is set). */
const RECEIPT_STATUSES: OrderStatus[] = ['paid', 'partially_refunded', 'refunded'];
export const hasReceipt = (o: { status: OrderStatus; paid_at: Date | null }) =>
  o.paid_at != null && RECEIPT_STATUSES.includes(o.status);

interface RunListRow {
  id: number;
  play_mode: Mode;
  play_date: string;
  status: RunStatus;
  run_score: number;
  kind: OrderKind;
  buyer_user_id: number;
  order_code: string;
  amount: number;
  order_status: OrderStatus;
  paid_at: Date | null;
  group_name: string | null;
}

/** Newest first (at most `limit`). Only the player's own runs; order details only for orders the player bought. */
export async function myRuns(db: Db, userId: number, limit = 100): Promise<MyRunItem[]> {
  const rows = await q<RunListRow>(
    db,
    `SELECT r.id, r.play_mode, DATE_FORMAT(r.play_date, '%Y-%m-%d') AS play_date, r.status, r.run_score,
            o.kind, o.buyer_user_id, o.order_code, o.amount, o.status AS order_status, o.paid_at, g.group_name
       FROM runs r
       JOIN orders o ON o.id = r.order_id
       LEFT JOIN player_groups g ON g.id = r.group_id
      WHERE r.user_id = ?
      ORDER BY r.play_date DESC, r.id DESC
      LIMIT ?`,
    [userId, limit],
  );
  const done = await stationsDone(
    db,
    rows.map((r) => Number(r.id)),
  );
  const total = await stationsTotal(db);
  return rows.map((r) => {
    const buyer = Number(r.buyer_user_id) === userId;
    const paid = buyer && hasReceipt({ status: r.order_status, paid_at: r.paid_at });
    return {
      id: Number(r.id),
      play_date: r.play_date,
      mode: r.play_mode,
      kind: r.kind,
      status: r.status,
      run_score: Number(r.run_score),
      stations_done: done.get(Number(r.id)) ?? 0,
      stations_total: total,
      group_name: r.group_name ?? null,
      is_buyer: buyer,
      order_code: buyer ? r.order_code : null,
      amount_paid: paid ? Number(r.amount) : null,
      order_status: buyer ? r.order_status : null,
      receipt_path: paid ? `/me/runs/${Number(r.id)}/receipt.pdf` : null,
    };
  });
}

interface RankRow {
  id: number;
  user_id: number;
  run_score: number;
  play_mode: Mode;
  completed_at: Date | null;
  hidden: number;
  flagged: number;
}

/**
 * Solo season rank of the player's best run on the board of that run's mode (owner 2026-12-15: boards are per mode;
 * 04 §6: each player's best run, flagged plays and hidden names left out, ties → who completed first).
 * Same rule as RunComplete's live "today" rank, over the season instead of a day.
 */
export async function seasonRank(db: Db, userId: number, seasonId: number): Promise<number | null> {
  const rows = await q<RankRow>(
    db,
    `SELECT r.id, r.user_id, r.run_score, r.play_mode, r.completed_at,
            (u.nickname_status = 'reported' OR u.deleted_at IS NOT NULL) AS hidden,
            EXISTS (SELECT 1 FROM plays p WHERE p.run_id = r.id AND p.review_status = 'pending') AS flagged
       FROM runs r JOIN users u ON u.id = r.user_id
      WHERE r.season_id = ? AND r.status <> 'refunded'`,
    [seasonId],
  );
  const toBoard = (r: RankRow): BoardRow => ({
    entityId: Number(r.id),
    userId: Number(r.user_id),
    displayName: '',
    score: Number(r.run_score),
    mode: r.play_mode,
    completedAt: r.completed_at,
    hidden: !!Number(r.hidden),
    flagged: !!Number(r.flagged),
  });
  const mine = rows
    .filter((r) => Number(r.user_id) === userId)
    .map(toBoard)
    .filter((r) => !r.hidden && !r.flagged)
    .sort(compareRows)[0];
  if (!mine || mine.score <= 0) return null;
  const others = rankBoard(rows.filter((r) => Number(r.user_id) !== userId).map(toBoard), { solo: true, mode: mine.mode });
  return 1 + others.filter((o) => compareRows(o, mine) < 0).length;
}

export async function myStats(db: Db, userId: number, at: Date): Promise<MyStats> {
  const season = await contentSeason(db, at);
  const [runs, duels, species, gp, rank, last] = await Promise.all([
    one<{ n: number; best: number | null }>(
      db,
      "SELECT COUNT(*) AS n, MAX(run_score) AS best FROM runs WHERE user_id = ? AND status <> 'refunded'",
      [userId],
    ),
    one<{ won: number | null; lost: number | null; draw: number | null }>(
      db,
      `SELECT SUM(winner_side = side) AS won,
              SUM(winner_side IN ('p1','p2') AND winner_side <> side) AS lost,
              SUM(winner_side = 'none') AS draw
         FROM (SELECT winner_side, IF(p1_user_id = ?, 'p1', 'p2') AS side
                 FROM matches WHERE status = 'finished' AND (p1_user_id = ? OR p2_user_id = ?)) m`,
      [userId, userId, userId],
    ),
    speciesProgress(db, userId, season),
    balance(db, userId),
    seasonRank(db, userId, season),
    one<{ group_name: string | null }>(
      db,
      'SELECT g.group_name FROM runs r LEFT JOIN player_groups g ON g.id = r.group_id WHERE r.user_id = ? ORDER BY r.id DESC LIMIT 1',
      [userId],
    ),
  ]);
  return {
    runs: Number(runs?.n ?? 0),
    best_score: Number(runs?.best ?? 0),
    season_rank: rank,
    cards: { owned: species.have, total: species.total },
    duels: { won: Number(duels?.won ?? 0), lost: Number(duels?.lost ?? 0), draw: Number(duels?.draw ?? 0) },
    gp_balance: gp,
    group_name: last?.group_name ?? null,
  };
}
