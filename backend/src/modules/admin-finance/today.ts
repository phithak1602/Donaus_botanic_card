import { Router } from 'express';
import { z } from 'zod';
import type { AdminTodayPlayer, AdminTodayPlayers, AdminTodayStatus } from '@bcq/shared';
import { getPool, q } from '../../db';
import { ah } from '../../lib/errors';
import { parse } from '../../lib/http';
import { now, today } from '../../lib/time';
import { settings } from '../../settings';
import { staffSession } from '../admin/staff';

export const todayRouter = Router();

const pageQuery = z.object({
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

interface Row {
  id: number;
  nickname: string;
  group_name: string | null;
  name_status: string | null;
  started_at: Date;
  run_score: number;
  status: string;
  completed_at: Date | null;
}

const statusOf = (r: Row): AdminTodayStatus =>
  r.completed_at != null ? 'completed' : r.status === 'expired' ? 'stopped' : 'playing';

todayRouter.get(
  '/admin/today-players',
  ...staffSession(),
  ah(async (req, res) => {
    const { before, limit } = parse(pageQuery, req.query);
    const db = getPool();
    const day = today(await settings(), now());
    const rows = await q<Row>(
      db,
      `SELECT r.id, u.nickname, g.group_name, g.name_status, r.started_at, r.run_score, r.status, r.completed_at
         FROM runs r
         JOIN users u ON u.id = r.user_id
         LEFT JOIN player_groups g ON g.id = r.group_id
        WHERE r.play_date = ? AND r.status <> 'refunded' ${before ? 'AND r.id < ?' : ''}
        ORDER BY r.id DESC LIMIT ?`,
      before ? [day, before, limit] : [day, limit],
    );
    const ids = rows.map((r) => Number(r.id));
    const counts = ids.length
      ? await q<{ run_id: number; n: number }>(
          db,
          `SELECT run_id, COUNT(DISTINCT station_id) AS n FROM plays
            WHERE run_id IN (${ids.map(() => '?').join(',')}) AND station_id IS NOT NULL GROUP BY run_id`,
          ids,
        )
      : [];
    const byRun = new Map(counts.map((c) => [Number(c.run_id), Number(c.n)]));
    const out: AdminTodayPlayers = {
      rows: rows.map((r): AdminTodayPlayer => ({
        run_id: Number(r.id),
        nickname: r.nickname,
        group_name: r.group_name && r.name_status !== 'reported' ? r.group_name : null,
        started_at: new Date(r.started_at).toISOString(),
        stations: byRun.get(Number(r.id)) ?? 0,
        score: Number(r.run_score),
        status: statusOf(r),
      })),
      next: rows.length === limit ? Number(rows[rows.length - 1].id) : null,
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);
