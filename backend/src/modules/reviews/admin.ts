import { Router } from 'express';
import { z } from 'zod';
import type { AdminFeedbackComment, AdminFeedbackComments, AdminFeedbackSummary, GameId } from '@bcq/shared';
import { getPool, one, q } from '../../db';
import { ah } from '../../lib/errors';
import { parse } from '../../lib/http';
import { parseRange } from '../../lib/range';
import { staffSession } from '../admin/staff';
import { seasonStartDay } from '../leaderboard/season';

export const adminFeedbackRouter = Router();

const MAX_DAYS = 400;
const FAV_SHOWN = 3;
const IN_RANGE = "r.play_date >= ? AND r.play_date <= ? AND r.status <> 'refunded'";

const commentsQuery = z.object({
  stars: z.coerce.number().int().min(1).max(5).optional(),
  text: z.literal('1').optional(),
  sort: z.enum(['new', 'low']).default('new'),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  per_page: z.coerce.number().int().min(1).max(50).default(10),
});

const ORDER_SQL = {
  new: 'rr.created_at DESC, rr.run_id DESC',
  low: 'rr.stars, rr.created_at DESC, rr.run_id DESC',
} as const;

adminFeedbackRouter.get(
  '/admin/feedback',
  ...staffSession(),
  ah(async (req, res) => {
    const { from, to } = parseRange(req.query, { maxDays: MAX_DAYS });
    const db = getPool();
    const stars = await q<{ stars: number; n: number }>(
      db,
      `SELECT rr.stars, COUNT(*) AS n FROM run_reviews rr JOIN runs r ON r.id = rr.run_id
        WHERE ${IN_RANGE} GROUP BY rr.stars`,
      [from, to],
    );
    const finished = await one<{ n: number }>(
      db,
      `SELECT COUNT(*) AS n FROM runs r WHERE ${IN_RANGE} AND (r.completed_at IS NOT NULL OR r.status = 'expired')`,
      [from, to],
    );
    const fav = await q<{ station_id: number; game: GameId; n: number }>(
      db,
      `SELECT rr.fav_station_id AS station_id, s.game_type AS game, COUNT(*) AS n
         FROM run_reviews rr JOIN runs r ON r.id = rr.run_id JOIN stations s ON s.id = rr.fav_station_id
        WHERE ${IN_RANGE} GROUP BY rr.fav_station_id, s.game_type ORDER BY n DESC, station_id LIMIT ?`,
      [from, to, FAV_SHOWN],
    );
    const counts = [0, 0, 0, 0, 0];
    for (const s of stars) counts[Number(s.stars) - 1] = Number(s.n);
    const total = counts.reduce((a, b) => a + b, 0);
    const sum = counts.reduce((a, b, i) => a + b * (i + 1), 0);
    const out: AdminFeedbackSummary = {
      from,
      to,
      season_start: await seasonStartDay(db),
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
    const { from, to } = parseRange(req.query, { maxDays: MAX_DAYS });
    const ask = parse(commentsQuery, req.query);
    const db = getPool();
    const where = [IN_RANGE, ask.stars ? 'rr.stars = ?' : '', ask.text ? 'rr.comment IS NOT NULL' : '']
      .filter(Boolean)
      .join(' AND ');
    const params = [from, to, ...(ask.stars ? [ask.stars] : [])];
    const counted = await one<{ n: number }>(
      db,
      `SELECT COUNT(*) AS n FROM run_reviews rr JOIN runs r ON r.id = rr.run_id WHERE ${where}`,
      params,
    );
    const total = Number(counted?.n ?? 0);
    const page = Math.min(ask.page, Math.max(1, Math.ceil(total / ask.per_page)));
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
        WHERE ${where} ORDER BY ${ORDER_SQL[ask.sort]} LIMIT ? OFFSET ?`,
      [...params, ask.per_page, (page - 1) * ask.per_page],
    );
    const out: AdminFeedbackComments = {
      rows: rows.map((r): AdminFeedbackComment => ({
        run_id: Number(r.run_id),
        nickname: r.nickname,
        stars: Number(r.stars),
        fav_game: r.fav,
        comment: r.comment,
        created_at: new Date(r.created_at).toISOString(),
      })),
      total,
      page,
      per_page: ask.per_page,
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);
