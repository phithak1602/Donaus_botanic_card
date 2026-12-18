// AdminDashboard (GET /admin/dashboard, docs/08 "ผู้เล่นวันนี้ ยอดขาย ความหนาแน่นต่อสถานี สถานีมีปัญหา คิวตรวจ").
// Both roles; money (sales, refunds to do, open checkouts) is left out (null) for role staff.
import { Router } from 'express';
import type { AdminCameraAlert, AdminDashboard, AdminDashShop, AdminDashStation, DashStationStatus } from '@bcq/shared';
import { getPool, one, q } from '../../db';
import { ah } from '../../lib/errors';
import { now, startOfToday, today } from '../../lib/time';
import { settings } from '../../settings';
import { staffSession } from '../admin/staff';
import { refundCandidates } from './refunds';
import { adminCfg } from './service';

export const dashboardRouter = Router();

const DAY = 86_400_000;

dashboardRouter.get(
  '/admin/dashboard',
  ...staffSession(),
  ah(async (req, res) => {
    const db = getPool();
    const s = await settings();
    const cfg = adminCfg(s);
    const at = now();
    const day = today(s, at);
    const from = startOfToday(s, at);
    const to = new Date(from.getTime() + DAY);
    const isAdmin = req.staff!.role === 'admin';

    // players today: distinct players with a run bought today (not refunded), by the kind of the order
    const kinds = await q<{ kind: string; n: number }>(
      db,
      `SELECT o.kind, COUNT(DISTINCT r.user_id) AS n
         FROM runs r JOIN orders o ON o.id = r.order_id
        WHERE r.play_date = ? AND r.status <> 'refunded'
        GROUP BY o.kind`,
      [day],
    );
    const byKind = Object.fromEntries(kinds.map((k) => [k.kind, Number(k.n)])) as Record<string, number>;
    const total = await one<{ n: number }>(
      db,
      "SELECT COUNT(DISTINCT user_id) AS n FROM runs WHERE play_date = ? AND status <> 'refunded'",
      [day],
    );

    // completion: runs bought today; minutes from the first check-in to the 10th station
    const comp = await one<{ runs: number; done: number; avg_s: number | null }>(
      db,
      `SELECT COUNT(*) AS runs, SUM(r.completed_at IS NOT NULL) AS done,
              AVG(CASE WHEN r.completed_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, fc.first_at, r.completed_at) END) AS avg_s
         FROM runs r
         LEFT JOIN (SELECT run_id, MIN(created_at) AS first_at FROM checkins GROUP BY run_id) fc ON fc.run_id = r.id
        WHERE r.play_date = ? AND r.status <> 'refunded'`,
      [day],
    );
    const runs = Number(comp?.runs ?? 0);
    const completed = Number(comp?.done ?? 0);

    // stations: players there now (live token), check-ins and plays today, share played on the fallback game
    const st = await q<{
      id: number;
      house_name_th: string;
      game_type: string;
      active: number;
      closed_reason: string | null;
      force_fallback: number;
    }>(db, 'SELECT id, house_name_th, game_type, active, closed_reason, force_fallback FROM stations ORDER BY id');
    const ci = await q<{ station_id: number; today: number; now_: number }>(
      db,
      `SELECT station_id, COUNT(*) AS today, COUNT(DISTINCT CASE WHEN expires_at > ? THEN user_id END) AS now_
         FROM checkins WHERE created_at >= ? AND created_at < ? GROUP BY station_id`,
      [at, from, to],
    );
    const pl = await q<{ station_id: number; n: number; fb: number }>(
      db,
      `SELECT station_id, COUNT(*) AS n, SUM(is_fallback) AS fb FROM plays
        WHERE station_id IS NOT NULL AND play_date = ? GROUP BY station_id`,
      [day],
    );
    const ciBy = new Map(ci.map((c) => [Number(c.station_id), c]));
    const plBy = new Map(pl.map((p) => [Number(p.station_id), p]));
    const camera: AdminCameraAlert[] = [];
    const stations: AdminDashStation[] = st.map((r) => {
      const id = Number(r.id);
      const plays = Number(plBy.get(id)?.n ?? 0);
      const fb = Number(plBy.get(id)?.fb ?? 0);
      const nowN = Number(ciBy.get(id)?.now_ ?? 0);
      const forced = !!Number(r.force_fallback);
      const active = !!Number(r.active);
      // players choosing the fallback themselves (camera / motion sensor would not start) — only while not forced
      const pct = plays ? Math.round((fb / plays) * 100) : 0;
      const cameraIssue = active && !forced && plays >= cfg.camera_issue_min_plays && pct >= cfg.camera_issue_pct;
      if (cameraIssue)
        camera.push({ station_id: id, name: r.house_name_th, plays_today: plays, fallback_plays_today: fb, pct });
      const status: DashStationStatus = !active
        ? 'closed'
        : cameraIssue
          ? 'camera'
          : forced
            ? 'forced'
            : nowN >= cfg.busy_players
              ? 'busy'
              : 'ok';
      return {
        id,
        name: r.house_name_th,
        game: r.game_type as AdminDashStation['game'],
        active,
        closed_reason: r.closed_reason,
        force_fallback: forced,
        now: nowN,
        checkins_today: Number(ciBy.get(id)?.today ?? 0),
        plays_today: plays,
        fallback_plays_today: fb,
        status,
      };
    });
    camera.sort((a, b) => b.pct - a.pct);

    // review queues (decisions in AdminReview)
    const rv = await one<{ plays: number; users: number; groups: number }>(
      db,
      `SELECT (SELECT COUNT(*) FROM plays WHERE review_status = 'pending') AS plays,
              (SELECT COUNT(*) FROM users WHERE nickname_status = 'reported' AND deleted_at IS NULL) AS users,
              (SELECT COUNT(*) FROM player_groups WHERE name_status = 'reported') AS \`groups\``,
    );

    // shops: accounts, redemptions confirmed today
    const shopRows = await q<{
      id: number;
      name_th: string;
      shop_kind: AdminDashShop['kind'];
      active: number;
      staff: number;
      n: number;
      baht: number;
      gp: number;
    }>(
      db,
      `SELECT s.id, s.name_th, s.shop_kind, s.active,
              (SELECT COUNT(*) FROM shop_staff ss WHERE ss.shop_id = s.id AND ss.active = 1) AS staff,
              COUNT(rd.id) AS n, COALESCE(SUM(rd.discount_baht), 0) AS baht, COALESCE(SUM(rd.gp_used), 0) AS gp
         FROM shops s
         LEFT JOIN redemptions rd ON rd.shop_id = s.id AND rd.status = 'redeemed' AND rd.redeemed_at >= ? AND rd.redeemed_at < ?
        GROUP BY s.id ORDER BY s.active DESC, s.id`,
      [from, to],
    );
    const disc = await one<{ baht: number; gp: number; n: number }>(
      db,
      `SELECT COALESCE(SUM(discount_baht), 0) AS baht, COALESCE(SUM(gp_used), 0) AS gp, COUNT(*) AS n
         FROM redemptions WHERE status = 'redeemed' AND redeemed_at >= ? AND redeemed_at < ?`,
      [from, to],
    );

    const runTotals = await one<{
      started: number;
      playing: number;
      completed: number;
      stopped: number;
      score: number;
    }>(
      db,
      `SELECT COUNT(*) AS started,
              COALESCE(SUM(status = 'active' AND completed_at IS NULL), 0) AS playing,
              COALESCE(SUM(completed_at IS NOT NULL), 0) AS completed,
              COALESCE(SUM(status = 'expired' AND completed_at IS NULL), 0) AS stopped,
              COALESCE(SUM(run_score), 0) AS score
         FROM runs WHERE play_date = ? AND status <> 'refunded'`,
      [day],
    );
    const rvToday = await one<{ n: number; avg: number | null }>(
      db,
      `SELECT COUNT(*) AS n, AVG(rr.stars) AS avg FROM run_reviews rr JOIN runs r ON r.id = rr.run_id
        WHERE r.play_date = ? AND r.status <> 'refunded'`,
      [day],
    );
    const shift = (24 - from.getUTCHours()) % 24;
    const hours = await q<{ h: number; n: number }>(
      db,
      `SELECT HOUR(started_at) AS h, COUNT(*) AS n FROM runs
        WHERE play_date = ? AND status <> 'refunded' GROUP BY HOUR(started_at)`,
      [day],
    );
    const hourly = hours
      .map((r) => ({ hour: (Number(r.h) + shift) % 24, n: Number(r.n) }))
      .sort((a, b) => a.hour - b.hour);

    let sales: AdminDashboard['sales'] = null;
    let refundTodo: number | null = null;
    let pending: number | null = null;
    if (isAdmin) {
      const sa = await one<{ amount: number; orders: number; seats: number }>(
        db,
        `SELECT COALESCE(SUM(amount), 0) AS amount, COUNT(*) AS orders, COALESCE(SUM(seats), 0) AS seats
           FROM orders WHERE paid_at >= ? AND paid_at < ? AND status IN ('paid','partially_refunded','refunded')`,
        [from, to],
      );
      const rf = await one<{ amount: number }>(
        db,
        'SELECT COALESCE(SUM(amount), 0) AS amount FROM order_refunds WHERE created_at >= ? AND created_at < ?',
        [from, to],
      );
      const amount = Number(sa?.amount ?? 0);
      const refunded = Number(rf?.amount ?? 0);
      sales = {
        amount,
        refunded,
        net: Math.round((amount - refunded) * 100) / 100,
        orders: Number(sa?.orders ?? 0),
        seats: Number(sa?.seats ?? 0),
      };
      refundTodo = (await refundCandidates(db, s, at)).length;
      const pe = await one<{ n: number }>(
        db,
        "SELECT COUNT(*) AS n FROM orders WHERE status IN ('pending','invoiced')",
      );
      pending = Number(pe?.n ?? 0);
    }

    const out: AdminDashboard = {
      date: day,
      generated_at: at.toISOString(),
      players: {
        total: Number(total?.n ?? 0),
        solo: byKind.solo ?? 0,
        team: byKind.team ?? 0,
        school: byKind.school ?? 0,
      },
      sales,
      discounts: { baht: Number(disc?.baht ?? 0), gp: Number(disc?.gp ?? 0), count: Number(disc?.n ?? 0) },
      completion: {
        runs,
        completed,
        pct: runs ? Math.round((completed / runs) * 100) : null,
        avg_minutes: comp?.avg_s == null ? null : Math.round(Number(comp.avg_s) / 60),
      },
      stations,
      busy_players: cfg.busy_players,
      bar_max_players: cfg.bar_max_players,
      alerts: {
        camera,
        review_plays: Number(rv?.plays ?? 0),
        reported_names: Number(rv?.users ?? 0) + Number(rv?.groups ?? 0),
        refund_candidates: refundTodo,
        pending_orders: pending,
      },
      today: {
        started: Number(runTotals?.started ?? 0),
        playing: Number(runTotals?.playing ?? 0),
        completed: Number(runTotals?.completed ?? 0),
        stopped: Number(runTotals?.stopped ?? 0),
        score_total: Number(runTotals?.score ?? 0),
        reviews: Number(rvToday?.n ?? 0),
        avg_stars: rvToday?.avg == null ? null : Math.round(Number(rvToday.avg) * 10) / 10,
      },
      hourly,
      shops: shopRows.map((r) => ({
        id: Number(r.id),
        name: r.name_th,
        kind: r.shop_kind,
        active: !!Number(r.active),
        staff: Number(r.staff),
        count: Number(r.n),
        discount_baht: Number(r.baht),
        gp: Number(r.gp),
      })),
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);
