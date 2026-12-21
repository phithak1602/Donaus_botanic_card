import { Router } from 'express';
import type { AdminCameraAlert, AdminCrowdAlert, AdminDashboard } from '@bcq/shared';
import { getPool, one, q } from '../../db';
import { ah } from '../../lib/errors';
import { now, startOfToday, today } from '../../lib/time';
import { settings } from '../../settings';
import { cameraIssues } from '../admin/camera';
import { liveByStation } from '../admin/live';
import { staffSession } from '../admin/staff';
import { adminCfg } from './service';

export const dashboardRouter = Router();

const DAY = 86_400_000;

dashboardRouter.get(
  '/admin/dashboard',
  ...staffSession(),
  ah(async (_req, res) => {
    const db = getPool();
    const s = await settings();
    const cfg = adminCfg(s);
    const at = now();
    const day = today(s, at);
    const from = startOfToday(s, at);
    const to = new Date(from.getTime() + DAY);

    const people = await one<{ players: number; playing: number; completed: number }>(
      db,
      `SELECT COUNT(DISTINCT user_id) AS players,
              COUNT(DISTINCT CASE WHEN status = 'active' AND completed_at IS NULL THEN user_id END) AS playing,
              COUNT(DISTINCT CASE WHEN completed_at IS NOT NULL THEN user_id END) AS completed
         FROM runs WHERE play_date = ? AND status <> 'refunded'`,
      [day],
    );
    const stars = await one<{ n: number; avg: number | null }>(
      db,
      `SELECT COUNT(*) AS n, AVG(rr.stars) AS avg FROM run_reviews rr JOIN runs r ON r.id = rr.run_id
        WHERE r.play_date = ? AND r.status <> 'refunded'`,
      [day],
    );
    const discounts = await one<{ baht: number; n: number }>(
      db,
      `SELECT COALESCE(SUM(discount_baht), 0) AS baht, COUNT(*) AS n
         FROM redemptions
        WHERE kind = 'discount' AND status = 'redeemed' AND redeemed_at >= ? AND redeemed_at < ?`,
      [from, to],
    );
    const waiting = await one<{ plays: number; users: number; teams: number }>(
      db,
      `SELECT (SELECT COUNT(*) FROM plays WHERE review_status = 'pending') AS plays,
              (SELECT COUNT(*) FROM users WHERE nickname_status = 'reported' AND deleted_at IS NULL) AS users,
              (SELECT COUNT(*) FROM player_groups WHERE name_status = 'reported') AS teams`,
    );

    const stations = await q<{ id: number; house_name_th: string; active: number; force_fallback: number }>(
      db,
      'SELECT id, house_name_th, active, force_fallback FROM stations ORDER BY id',
    );
    const live = await liveByStation(db, at);
    const issues = await cameraIssues(db, s, at);
    const crowded: AdminCrowdAlert[] = [];
    const camera: AdminCameraAlert[] = [];
    for (const r of stations) {
      const station = { station_id: Number(r.id), name: r.house_name_th };
      const inside = live.get(station.station_id) ?? 0;
      const pct = issues.get(station.station_id);
      if (inside > 0 && inside >= cfg.busy_players) crowded.push({ ...station, now: inside });
      if (pct !== undefined && Number(r.active) && !Number(r.force_fallback)) camera.push({ ...station, pct });
    }
    crowded.sort((a, b) => b.now - a.now);
    camera.sort((a, b) => b.pct - a.pct);

    const out: AdminDashboard = {
      date: day,
      generated_at: at.toISOString(),
      today: {
        players: Number(people?.players ?? 0),
        playing: Number(people?.playing ?? 0),
        completed: Number(people?.completed ?? 0),
        reviews: Number(stars?.n ?? 0),
        avg_stars: stars?.avg == null ? null : Math.round(Number(stars.avg) * 10) / 10,
      },
      discounts: { baht: Number(discounts?.baht ?? 0), count: Number(discounts?.n ?? 0) },
      busy_players: cfg.busy_players,
      alerts: {
        crowded,
        camera,
        review_plays: Number(waiting?.plays ?? 0),
        reported_names: Number(waiting?.users ?? 0) + Number(waiting?.teams ?? 0),
      },
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);
