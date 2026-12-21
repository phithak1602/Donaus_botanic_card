// AdminStations ◇ rows (08: "พิกัดโรงเรือนและจุดสำรวจ (lat/lng/รัศมี)"): the outdoor explorer spots E1–E3.
// Staff and admin both manage them, as the stations. Coordinates, alert radius, open/closed and which plant (= which
// explorer card of the season on the map) a spot shows. Every change is written to audit_log in the same transaction.
// explore_spots has no season column: a spot shows the explorer card of its plant in the season (DECISIONS.md), so a
// spot may only show a plant that has an explorer card in that season, and one plant at one spot.
import { Router } from 'express';
import { z } from 'zod';
import type { AdminExploreSpot, AdminExploreSpotsResponse, Settings } from '@bcq/shared';
import { exec, getPool, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { ah, conflict, notFound } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { now, today } from '../../lib/time';
import { settings } from '../../settings';
import { spotRadius } from '../explore/service';
import { completeCardIds } from '../admin-cards/service';
import { contentSeason } from '../stations/content';
import { staffSession } from './staff';

export const adminExploreSpotsRouter = Router();

interface SpotDbRow {
  id: number;
  code: string;
  plant_id: number;
  lat: number | string | null;
  lng: number | string | null;
  radius_m: number;
  active: number;
  name_th: string;
  scientific: string;
  template_id: number | null;
  card_no: string | null;
  art_url: string | null;
}

const num = (v: unknown) => (v == null ? null : Number(v));

async function spotViews(db: Db, s: Settings, at: Date, onlyId?: number): Promise<AdminExploreSpotsResponse> {
  const seasonId = await contentSeason(db, at);
  const rows = await q<SpotDbRow>(
    db,
    `SELECT e.id, e.code, e.plant_id, e.lat, e.lng, e.radius_m, e.active, p.name_th, p.scientific,
            t.id AS template_id, t.card_no, t.art_url
       FROM explore_spots e
       JOIN plants p ON p.id = e.plant_id
       LEFT JOIN card_templates t ON t.plant_id = e.plant_id AND t.season_id = ? AND t.kind = 'explorer'
      ${onlyId == null ? '' : 'WHERE e.id = ?'}
      ORDER BY e.code, e.id`,
    onlyId == null ? [seasonId] : [seasonId, onlyId],
  );
  // "อยู่ตอนนี้" of a station = players holding a check-in token (settings.checkin_token_minutes); a spot has no
  // check-in, so the same window is counted back from its explorer plays
  const since = new Date(at.getTime() - (Number(s.checkin_token_minutes) || 0) * 60_000);
  const counts = await q<{ spot_id: number; n: number; players: number }>(
    db,
    `SELECT spot_id, COUNT(*) AS n, COUNT(DISTINCT user_id) AS players
       FROM plays WHERE spot_id IS NOT NULL AND play_date = ? GROUP BY spot_id`,
    [today(s, at)],
  );
  const recent = await q<{ spot_id: number | null; players: number }>(
    db,
    `SELECT spot_id, COUNT(DISTINCT user_id) AS players FROM plays
      WHERE spot_id IS NOT NULL AND created_at >= ? AND created_at <= ? GROUP BY spot_id WITH ROLLUP`,
    [since, at],
  );
  const nowBy = new Map(recent.filter((r) => r.spot_id != null).map((r) => [Number(r.spot_id), Number(r.players)]));
  const nowAll = Number(recent.find((r) => r.spot_id == null)?.players ?? 0);
  const by = new Map(counts.map((c) => [Number(c.spot_id), c]));
  const complete = await completeCardIds(
    db,
    rows.filter((r) => r.template_id != null).map((r) => Number(r.template_id)),
  );
  const spots: AdminExploreSpot[] = rows.map((r) => ({
    id: Number(r.id),
    code: r.code,
    plant: { id: Number(r.plant_id), name_th: r.name_th, scientific: r.scientific },
    lat: num(r.lat),
    lng: num(r.lng),
    radius_m: Number(r.radius_m),
    effective_radius_m: spotRadius(r, s),
    active: !!Number(r.active),
    card:
      r.template_id == null
        ? null
        : { template_id: Number(r.template_id), card_no: r.card_no ?? '', complete: complete.has(Number(r.template_id)), art: r.art_url },
    plays_today: Number(by.get(Number(r.id))?.n ?? 0),
    players_today: Number(by.get(Number(r.id))?.players ?? 0),
    players_now: nowBy.get(Number(r.id)) ?? 0,
  }));
  const options = await q<{ id: number; name_th: string; scientific: string; template_id: number; card_no: string; spot_id: number | null }>(
    db,
    `SELECT p.id, p.name_th, p.scientific, t.id AS template_id, t.card_no,
            (SELECT MIN(e.id) FROM explore_spots e WHERE e.plant_id = p.id) AS spot_id
       FROM card_templates t JOIN plants p ON p.id = t.plant_id
      WHERE t.season_id = ? AND t.kind = 'explorer'
      ORDER BY t.card_no, p.id`,
    [seasonId],
  );
  return {
    season_id: seasonId,
    min_radius_m: Number(s.explore_radius_m) || 0,
    players_now: nowAll,
    spots,
    plant_options: options.map((o) => ({
      id: Number(o.id),
      name_th: o.name_th,
      scientific: o.scientific,
      template_id: Number(o.template_id),
      card_no: o.card_no,
      spot_id: num(o.spot_id),
    })),
  };
}

adminExploreSpotsRouter.get(
  '/admin/explore-spots',
  ...staffSession(),
  ah(async (_req, res) => {
    res.json(await spotViews(getPool(), await settings(), now()));
  }),
);

const patchBody = z
  .object({
    active: z.boolean().optional(),
    lat: z.number().min(-90).max(90).nullable().optional(),
    lng: z.number().min(-180).max(180).nullable().optional(),
    // SMALLINT UNSIGNED; the same range as settings.explore_radius_m
    radius_m: z.number().int().min(5).max(1000).optional(),
    plant_id: z.number().int().positive().optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, { message: 'nothing to change' });

const COLS = ['active', 'lat', 'lng', 'radius_m', 'plant_id'] as const;

adminExploreSpotsRouter.patch(
  '/admin/explore-spots/:id',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const body = parse(patchBody, req.body);
    const at = now();
    await tx(async (conn) => {
      const before = await one(conn, `SELECT id, code, ${COLS.join(', ')} FROM explore_spots WHERE id = ? FOR UPDATE`, [id]);
      if (!before) throw notFound('SPOT_NOT_FOUND');
      if (body.plant_id !== undefined && body.plant_id !== Number(before.plant_id)) {
        if (!(await one(conn, 'SELECT id FROM plants WHERE id = ?', [body.plant_id]))) throw notFound('PLANT_NOT_FOUND');
        // the spot shows the plant's explorer card of the season on the map: without one players would not see it
        const seasonId = await contentSeason(conn, at);
        const card = await one(conn, "SELECT id FROM card_templates WHERE season_id = ? AND plant_id = ? AND kind = 'explorer' LIMIT 1", [
          seasonId,
          body.plant_id,
        ]);
        if (!card) throw conflict('NO_EXPLORER_CARD', 'The plant has no explorer card in the season on the map', { season_id: seasonId });
        const used = await one<{ id: number; code: string }>(conn, 'SELECT id, code FROM explore_spots WHERE plant_id = ? AND id <> ? LIMIT 1 FOR UPDATE', [
          body.plant_id,
          id,
        ]);
        if (used) throw conflict('PLANT_IN_USE', 'The plant is already at another explorer spot', { spot_id: Number(used.id), code: used.code });
      }
      const cols = COLS.filter((c) => c in body);
      const vals = cols.map((c) => (typeof body[c] === 'boolean' ? (body[c] ? 1 : 0) : body[c]));
      await exec(conn, `UPDATE explore_spots SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...vals, id]);
      const was: Record<string, unknown> = {};
      for (const c of cols) was[c] = before[c] == null ? null : c === 'active' ? !!Number(before[c]) : Number(before[c]);
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'explore_spot_update',
        target: `explore_spot:${id}`,
        payload: { code: before.code, before: was, after: body },
      });
    });
    const view = await spotViews(getPool(), await settings(), now(), id);
    res.json(view.spots[0]);
  }),
);
