import { Router } from 'express';
import { zonedDate, type AdminStats, type AdminStatsStation, type GameId } from '@bcq/shared';
import { getPool, q } from '../../db';
import { ah } from '../../lib/errors';
import { parseRange } from '../../lib/range';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { adminCfg } from '../admin-finance/service';
import { resolveSeason } from '../leaderboard/season';
import { liveByStation } from './live';
import { staffSession } from './staff';

export const adminStatsRouter = Router();

const DAY_MS = 86_400_000;
const MAX_DAYS = 400;
const BANGKOK_HOURS = 7;

const dayAfter = (day: string, n: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

adminStatsRouter.get(
  '/admin/stats',
  ...staffSession(),
  ah(async (req, res) => {
    const { from, to } = parseRange(req.query, { maxDays: MAX_DAYS });
    const db = getPool();
    const s = await settings();
    const cfg = adminCfg(s);
    const at = now();
    const season = await resolveSeason(db);

    const perDay = await q<{ day: string; n: number }>(
      db,
      `SELECT DATE_FORMAT(play_date, '%Y-%m-%d') AS day, COUNT(DISTINCT user_id) AS n FROM runs
        WHERE play_date >= ? AND play_date <= ? AND status <> 'refunded' GROUP BY play_date`,
      [from, to],
    );
    const perHour = await q<{ h: number; n: number }>(
      db,
      `SELECT HOUR(started_at) AS h, COUNT(*) AS n FROM runs
        WHERE play_date >= ? AND play_date <= ? AND status <> 'refunded' GROUP BY HOUR(started_at)`,
      [from, to],
    );
    const played = await q<{ day: string }>(
      db,
      `SELECT DATE_FORMAT(d.play_date, '%Y-%m-%d') AS day
         FROM (SELECT DISTINCT play_date FROM runs WHERE play_date >= ?) d ORDER BY d.play_date`,
      [dayAfter(zonedDate(at), 1 - MAX_DAYS)],
    );
    const perStation = await q<{
      station_id: number;
      players: number;
      plays: number;
      fallbacks: number;
      step: number | null;
    }>(
      db,
      `SELECT station_id, COUNT(DISTINCT user_id) AS players, COUNT(*) AS plays, SUM(is_fallback) AS fallbacks,
              AVG(CASE WHEN review_status <> 'voided' THEN step END) AS step
         FROM plays WHERE play_date >= ? AND play_date <= ? AND station_id IS NOT NULL GROUP BY station_id`,
      [from, to],
    );
    const stations = await q<{
      id: number;
      house_name_th: string;
      game_type: GameId;
      active: number;
      force_fallback: number;
    }>(db, 'SELECT id, house_name_th, game_type, active, force_fallback FROM stations ORDER BY id');
    const live = await liveByStation(db, at);

    const players = new Map(perDay.map((r) => [r.day, Number(r.n)]));
    const days: AdminStats['days'] = [];
    for (let date = from; date <= to; date = dayAfter(date, 1)) days.push({ date, players: players.get(date) ?? 0 });
    const byStation = new Map(perStation.map((r) => [Number(r.station_id), r]));

    const out: AdminStats = {
      from,
      to,
      generated_at: at.toISOString(),
      season_start: season ? zonedDate(season.startsAt) : null,
      played_days: played.map((r) => r.day),
      days,
      hours: perHour
        .map((r) => ({ hour: (Number(r.h) + BANGKOK_HOURS) % 24, runs: Number(r.n) }))
        .sort((a, b) => a.hour - b.hour),
      stations: stations.map((r): AdminStatsStation => {
        const id = Number(r.id);
        const n = byStation.get(id);
        const plays = Number(n?.plays ?? 0);
        const pct = plays ? Math.round((Number(n?.fallbacks) / plays) * 100) : 0;
        const inside = live.get(id) ?? 0;
        return {
          id,
          name: r.house_name_th,
          game: r.game_type,
          players: Number(n?.players ?? 0),
          now: inside,
          avg_step: n?.step == null ? null : Math.round(Number(n.step) * 10) / 10,
          plays,
          fallback_pct: pct,
          busy: inside > 0 && inside >= cfg.busy_players,
          camera:
            Boolean(Number(r.active)) &&
            !Number(r.force_fallback) &&
            plays >= cfg.camera_issue_min_plays &&
            pct >= cfg.camera_issue_pct,
        };
      }),
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);
