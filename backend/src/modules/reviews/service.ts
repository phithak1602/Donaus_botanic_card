import type { PoolConnection } from 'mysql2/promise';
import type { GameId, RunReviewState, RunReviewStation } from '@bcq/shared';
import { one, q, type Db } from '../../db';
import { notFound } from '../../lib/errors';

const PHONE = /(?<!\d)\d(?:[ -]?\d){8,9}(?!\d)/g;

export function maskPhones(text: string): string {
  return text.replace(PHONE, (m) => `xxx-xxx-${m.replace(/\D/g, '').slice(-4)}`);
}

export const COMMENT_MAX = 500;

export function cleanComment(text: string | null | undefined): string | null {
  const t = (text ?? '').trim();
  return t ? Array.from(maskPhones(t)).slice(0, COMMENT_MAX).join('') : null;
}

export interface ReviewRun {
  id: number;
  user_id: number;
  season_id: number;
  status: string;
  completed_at: Date | null;
}

export async function reviewRun(db: Db | PoolConnection, userId: number, runId: number): Promise<ReviewRun> {
  const run = await one<ReviewRun>(
    db,
    "SELECT id, user_id, season_id, status, completed_at FROM runs WHERE id = ? AND user_id = ? AND status <> 'refunded'",
    [runId, userId],
  );
  if (!run) throw notFound('RUN_NOT_FOUND');
  return run;
}

export const runEnded = (r: ReviewRun) => r.status === 'expired' || r.status === 'completed' || r.completed_at != null;

export async function playedStations(db: Db | PoolConnection, runId: number): Promise<RunReviewStation[]> {
  const rows = await q<{ id: number; game: string }>(
    db,
    `SELECT DISTINCT s.id, s.game_type AS game FROM plays p JOIN stations s ON s.id = p.station_id
      WHERE p.run_id = ? ORDER BY s.id`,
    [runId],
  );
  return rows.map((r) => ({ id: Number(r.id), game: r.game as GameId }));
}

export async function reviewPaid(db: Db | PoolConnection, run: ReviewRun): Promise<boolean> {
  const row = await one<{ id: number }>(
    db,
    "SELECT id FROM gp_ledger WHERE user_id = ? AND reason = 'review' AND ref_type = 'run' AND ref_id = ? LIMIT 1",
    [run.user_id, run.id],
  );
  return !!row;
}

export async function reviewState(db: Db, run: ReviewRun, gp: number): Promise<RunReviewState> {
  const done = await one<{ run_id: number }>(db, 'SELECT run_id FROM run_reviews WHERE run_id = ?', [run.id]);
  const reviewed = !!done || (await reviewPaid(db, run));
  const stations = await playedStations(db, run.id);
  return {
    can_review: !reviewed && runEnded(run) && stations.length > 0,
    reviewed,
    gp,
    stations,
  };
}
