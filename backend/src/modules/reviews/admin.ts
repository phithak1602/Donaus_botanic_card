import { Router } from 'express';
import { z } from 'zod';
import type { AdminFeedbackComment, AdminFeedbackComments, AdminFeedbackSummary, GameId } from '@bcq/shared';
import { getPool, one, q } from '../../db';
import { ah } from '../../lib/errors';
import { parse } from '../../lib/http';
import { now, today } from '../../lib/time';
import { settings } from '../../settings';
import { staffSession } from '../admin/staff';

export const adminFeedbackRouter = Router();

const days = z.enum(['1', '7', '30']).transform(Number);
const summaryQuery = z.object({ days });
const commentsQuery = z.object({
  days,
  filter: z.enum(['all', 'text', 'low']).default('all'),
  before: z
    .string()
    .regex(/^\d{1,13}_\d{1,15}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

function minusDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

async function range(n: number) {
  const to = today(await settings(), now());
  return { from: minusDays(to, n - 1), to };
}

const cursorOf = (r: { created_at: Date; run_id: number }) => `${new Date(r.created_at).getTime()}_${Number(r.run_id)}`;

const FILTER_SQL = { all: '', text: 'AND rr.comment IS NOT NULL', low: 'AND rr.stars <= 2' } as const;

adminFeedbackRouter.get(
  '/admin/feedback',
  ...staffSession(),
  ah(async (req, res) => {
    const { days: n } = parse(summaryQuery, req.query);
    const db = getPool();
    const { from, to } = await range(n);
    const inRange = "r.play_date >= ? AND r.play_date <= ? AND r.status <> 'refunded'";
    const stars = await q<{ stars: number; n: number }>(
      db,
      `SELECT rr.stars, COUNT(*) AS n FROM run_reviews rr JOIN runs r ON r.id = rr.run_id
        WHERE ${inRange} GROUP BY rr.stars`,
      [from, to],
    );
    const finished = await one<{ n: number }>(
      db,
      `SELECT COUNT(*) AS n FROM runs r WHERE ${inRange} AND (r.completed_at IS NOT NULL OR r.status = 'expired')`,
      [from, to],
    );
    const fav = await q<{ station_id: number; game: GameId; n: number }>(
      db,
      `SELECT rr.fav_station_id AS station_id, s.game_type AS game, COUNT(*) AS n
         FROM run_reviews rr JOIN runs r ON r.id = rr.run_id JOIN stations s ON s.id = rr.fav_station_id
        WHERE ${inRange} GROUP BY rr.fav_station_id, s.game_type ORDER BY n DESC, station_id LIMIT 5`,
      [from, to],
    );
    const counts = [0, 0, 0, 0, 0];
    for (const s of stars) counts[Number(s.stars) - 1] = Number(s.n);
    const total = counts.reduce((a, b) => a + b, 0);
    const sum = counts.reduce((a, b, i) => a + b * (i + 1), 0);
    const out: AdminFeedbackSummary = {
      from,
      to,
      reviews: total,
      finished_runs: Number(finished?.n ?? 0),
      avg_stars: total ? Math.round((sum / total) * 10) / 10 : null,
      stars: counts,
      fav: fav.map((f) => ({ station_id: Number(f.station_id), game: f.game, n: Number(f.n) })),
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

adminFeedbackRouter.get(
  '/admin/feedback/comments',
  ...staffSession(),
  ah(async (req, res) => {
    const { days: n, filter, before, limit } = parse(commentsQuery, req.query);
    const db = getPool();
    const { from, to } = await range(n);
    const inRange = "r.play_date >= ? AND r.play_date <= ? AND r.status <> 'refunded'";
    const cursor = before ? before.split('_').map(Number) : null;
    const rows = await q<{
      run_id: number;
      nickname: string;
      stars: number;
      fav: GameId | null;
      comment: string | null;
      created_at: Date;
    }>(
      db,
      `SELECT rr.run_id, u.nickname, rr.stars, s.game_type AS fav, rr.comment, rr.created_at
         FROM run_reviews rr JOIN runs r ON r.id = rr.run_id JOIN users u ON u.id = rr.user_id
         LEFT JOIN stations s ON s.id = rr.fav_station_id
        WHERE ${inRange} ${FILTER_SQL[filter]}
          ${cursor ? 'AND (rr.created_at < ? OR (rr.created_at = ? AND rr.run_id < ?))' : ''}
        ORDER BY rr.created_at DESC, rr.run_id DESC LIMIT ?`,
      cursor ? [from, to, new Date(cursor[0]), new Date(cursor[0]), cursor[1], limit] : [from, to, limit],
    );
    const c = await one<{ all_n: number; text_n: number; low_n: number }>(
      db,
      `SELECT COUNT(*) AS all_n, COALESCE(SUM(rr.comment IS NOT NULL), 0) AS text_n, COALESCE(SUM(rr.stars <= 2), 0) AS low_n
         FROM run_reviews rr JOIN runs r ON r.id = rr.run_id WHERE ${inRange}`,
      [from, to],
    );
    const ids = rows.map((r) => Number(r.run_id));
    const played = ids.length
      ? await q<{ run_id: number; n: number }>(
          db,
          `SELECT run_id, COUNT(DISTINCT station_id) AS n FROM plays
            WHERE run_id IN (${ids.map(() => '?').join(',')}) AND station_id IS NOT NULL GROUP BY run_id`,
          ids,
        )
      : [];
    const byRun = new Map(played.map((p) => [Number(p.run_id), Number(p.n)]));
    const out: AdminFeedbackComments = {
      rows: rows.map((r): AdminFeedbackComment => ({
        run_id: Number(r.run_id),
        nickname: r.nickname,
        stars: Number(r.stars),
        fav_game: r.fav,
        stations: byRun.get(Number(r.run_id)) ?? 0,
        comment: r.comment,
        created_at: new Date(r.created_at).toISOString(),
      })),
      counts: { all: Number(c?.all_n ?? 0), text: Number(c?.text_n ?? 0), low: Number(c?.low_n ?? 0) },
      next: rows.length === limit ? cursorOf(rows[rows.length - 1]) : null,
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);
