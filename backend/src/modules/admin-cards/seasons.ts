// Seasons (draft → live → ended), plants per station (GDD v0.3 §8 plant_change: staff / needs_art / fixed) and the
// plant list. Every garden staff account publishes and ends seasons; a season goes live only when every card is complete,
// and only one season is live at a time. Every change is audited in the same transaction.
import { Router } from 'express';
import { z } from 'zod';
import type { AdminSeasonStation, CardKind, GameId, MascotId, PlantChange, SeasonNotReady } from '@bcq/shared';
import { MASCOT_IDS, zonedDate } from '@bcq/shared';
import { exec, getPool, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { ah, bad, conflict, notFound } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { now } from '../../lib/time';
import { staffSession } from '../admin/staff';
import { withLiveFallback } from '../stations/service';
import {
  TEMPLATE_SQL,
  TZ,
  dayEnd,
  dayStart,
  guardSeason,
  requireSeason,
  seasonStates,
  seasonViews,
  stationCard,
  toPlant,
  toSummary,
  withStationFallback,
  type TemplateDbRow,
} from './service';

export const adminSeasonsRouter = Router();

const ymd = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)), 'invalid date');
const name = z.string().trim().max(100);
const optName = name
  .nullable()
  .optional()
  .transform((v) => (v === '' ? null : v));

// ── seasons ───────────────────────────────────────────────────────────────────────────────────────────────

adminSeasonsRouter.get(
  '/admin/seasons',
  ...staffSession(),
  ah(async (_req, res) => {
    res.json(await seasonViews(getPool(), now()));
  }),
);

const createBody = z
  .object({
    name_th: name.min(1),
    name_en: optName,
    name_zh: optName,
    start_date: ymd,
    end_date: ymd,
    copy_from: z.number().int().positive().nullable().optional(),
  })
  .strict()
  .refine((b) => b.start_date <= b.end_date, { message: 'start_date after end_date', path: ['end_date'] });

/** Copy the station plants and every card of `from` into `to` (content and pictures). */
async function copySeason(conn: Db, from: number, to: number) {
  const tpls = await q<any>(conn, 'SELECT * FROM card_templates WHERE season_id = ? ORDER BY id', [from]);
  const map = new Map<number, number>();
  for (const t of tpls) {
    const tr = (() => {
      try {
        const raw = typeof t.translation_status === 'string' ? JSON.parse(t.translation_status) : t.translation_status;
        const o: Record<string, string> = {};
        for (const l of ['en', 'zh']) o[l] = raw?.[l] === 'checked' ? 'done' : (raw?.[l] ?? 'pending');
        return JSON.stringify(o);
      } catch {
        return JSON.stringify({ en: 'pending', zh: 'pending' });
      }
    })();
    const js = (v: unknown) => (v == null ? null : typeof v === 'string' ? v : JSON.stringify(v));
    const r = await exec(
      conn,
      `INSERT INTO card_templates (season_id, plant_id, station_id, kind, card_no, art_url, game_assets, content, station_facts, quiz,
                                   host_mascot, mascot_lines, translation_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        to,
        t.plant_id,
        t.station_id,
        t.kind,
        t.card_no,
        t.art_url,
        js(t.game_assets),
        js(t.content),
        js(t.station_facts),
        js(t.quiz),
        t.host_mascot,
        js(t.mascot_lines),
        tr,
      ],
    );
    map.set(Number(t.id), Number(r.insertId));
  }
  const ss = await q<any>(conn, 'SELECT * FROM season_stations WHERE season_id = ?', [from]);
  for (const s of ss) {
    const tid = s.card_template_id != null ? (map.get(Number(s.card_template_id)) ?? null) : null;
    await exec(
      conn,
      'INSERT INTO season_stations (season_id, station_id, plant_id, card_template_id, host_mascot) VALUES (?, ?, ?, ?, ?)',
      [to, s.station_id, s.plant_id, tid, s.host_mascot],
    );
  }
  return { cards: tpls.length, stations: ss.length };
}

adminSeasonsRouter.post(
  '/admin/seasons',
  ...staffSession(),
  ah(async (req, res) => {
    const b = parse(createBody, req.body);
    const id = await tx(async (conn) => {
      let from = b.copy_from ?? null;
      if (b.copy_from === undefined)
        from =
          (await one<{ id: number }>(conn, 'SELECT id FROM seasons ORDER BY starts_at DESC, id DESC LIMIT 1'))?.id ??
          null;
      if (from != null && !(await one(conn, 'SELECT id FROM seasons WHERE id = ?', [from])))
        throw notFound('SEASON_NOT_FOUND', 'copy_from');
      const r = await exec(
        conn,
        "INSERT INTO seasons (name_th, name_en, name_zh, starts_at, ends_at, status, created_at) VALUES (?, ?, ?, ?, ?, 'draft', ?)",
        [b.name_th, b.name_en ?? null, b.name_zh ?? null, dayStart(b.start_date), dayEnd(b.end_date), now()],
      );
      const sid = Number(r.insertId);
      const copied = from != null ? await copySeason(conn, Number(from), sid) : { cards: 0, stations: 0 };
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'season_create',
        target: `season:${sid}`,
        payload: { ...b, copy_from: from, copied },
      });
      return sid;
    });
    const [view] = await seasonViews(getPool(), now(), id);
    res.status(201).json(view);
  }),
);

const patchBody = z
  .object({
    name_th: name.min(1).optional(),
    name_en: optName,
    name_zh: optName,
    start_date: ymd.optional(),
    end_date: ymd.optional(),
    status: z.enum(['live', 'ended']).optional(),
    end_live: z.boolean().optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).filter((k) => k !== 'end_live').length > 0, { message: 'nothing to change' });

adminSeasonsRouter.patch(
  '/admin/seasons/:id',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const b = parse(patchBody, req.body);
    const at = now();
    await tx(async (conn) => {
      const s = await requireSeason(conn, id, true);
      const before: Record<string, unknown> = {};
      const sets: Record<string, unknown> = {};
      if (s.status === 'ended') throw conflict('SEASON_ENDED', 'An ended season cannot change');
      for (const k of ['name_th', 'name_en', 'name_zh'] as const)
        if (b[k] !== undefined && b[k] !== s[k]) {
          before[k] = s[k];
          sets[k] = b[k];
        }
      const curStart = zonedDate(new Date(s.starts_at), TZ);
      const curEnd = zonedDate(new Date(s.ends_at), TZ);
      if (b.start_date && b.start_date !== curStart) {
        if (s.status !== 'draft') throw conflict('SEASON_LIVE', 'The first day of a live season is fixed');
        before.start_date = curStart;
        sets.starts_at = dayStart(b.start_date);
      }
      if (b.end_date && b.end_date !== curEnd) {
        if (s.status === 'live' && dayEnd(b.end_date).getTime() <= at.getTime())
          throw bad('END_IN_PAST', 'A live season cannot end in the past (end it instead)');
        before.end_date = curEnd;
        sets.ends_at = dayEnd(b.end_date);
      }
      const start = (sets.starts_at as Date | undefined) ?? new Date(s.starts_at);
      const end = (sets.ends_at as Date | undefined) ?? new Date(s.ends_at);
      if (start.getTime() > end.getTime()) throw bad('DATES_ORDER', 'The season ends before it starts');

      let ended: number | null = null;
      if (b.status && b.status !== s.status) {
        if (b.status === 'live') {
          if (s.status !== 'draft') throw conflict('BAD_TRANSITION', `${s.status} → live`);
          const [{ season: view, incomplete }] = await seasonStates(conn, at, id);
          // end date as changed by this same request
          const blockers = view.blockers.filter((x) => x !== 'ENDED_IN_PAST');
          if (end.getTime() <= at.getTime()) blockers.push('ENDED_IN_PAST');
          if (blockers.length)
            throw conflict('SEASON_NOT_READY', 'Every card must be complete and every station needs a plant', {
              blockers,
              stations: view.stations.without_card,
              cards: incomplete,
            } satisfies SeasonNotReady);
          const live = await one<{ id: number }>(
            conn,
            "SELECT id FROM seasons WHERE status = 'live' AND id <> ? FOR UPDATE",
            [id],
          );
          if (live) {
            if (!b.end_live)
              throw conflict('ANOTHER_SEASON_LIVE', 'Another season is live: end it first (end_live)', {
                season_id: Number(live.id),
              });
            await exec(conn, "UPDATE seasons SET status = 'ended', ends_at = LEAST(ends_at, ?) WHERE id = ?", [
              at,
              live.id,
            ]);
            ended = Number(live.id);
          }
          // a published season starts now at the latest (only one season is live, and players are sold the live one)
          if (start.getTime() > at.getTime()) sets.starts_at = at;
          sets.status = 'live';
          await exec(conn, 'UPDATE card_templates SET publish_at = ? WHERE season_id = ? AND publish_at IS NULL', [
            at,
            id,
          ]);
        } else {
          if (s.status !== 'live') throw conflict('BAD_TRANSITION', `${s.status} → ended`);
          sets.status = 'ended';
          if (end.getTime() > at.getTime()) sets.ends_at = at;
        }
        before.status = s.status;
      }
      if (!Object.keys(sets).length) return;
      const cols = Object.keys(sets);
      await exec(conn, `UPDATE seasons SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [
        ...cols.map((c) => sets[c]),
        id,
      ]);
      const action =
        sets.status === 'live' ? 'season_publish' : sets.status === 'ended' ? 'season_end' : 'season_update';
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action,
        target: `season:${id}`,
        payload: { before, after: b, ended_season: ended },
      });
      if (ended != null)
        await audit(conn, {
          actorType: 'staff',
          actorId: req.staff!.sub,
          action: 'season_end',
          target: `season:${ended}`,
          payload: { by_publish_of: id },
        });
    });
    const [view] = await seasonViews(getPool(), now(), id);
    res.json(view);
  }),
);

// ── plants per station ────────────────────────────────────────────────────────────────────────────────────

interface StationDbRow {
  id: number;
  house_name_th: string;
  game_type: GameId;
  plant_change: PlantChange;
}

async function stationTemplate(
  db: Db,
  seasonId: number,
  ss: { station_id: number; plant_id: number; card_template_id: number | null },
) {
  const r =
    ss.card_template_id != null
      ? await one<TemplateDbRow>(db, `${TEMPLATE_SQL} WHERE t.id = ?`, [ss.card_template_id])
      : await one<TemplateDbRow>(
          db,
          `${TEMPLATE_SQL} WHERE t.season_id = ? AND t.plant_id = ? AND t.station_id = ? LIMIT 1`,
          [seasonId, ss.plant_id, ss.station_id],
        );
  return r ? (await withStationFallback(db, [r]))[0] : null;
}

async function seasonStations(db: Db, seasonId: number, onlyStation?: number): Promise<AdminSeasonStation[]> {
  const stations = await withLiveFallback(
    db,
    await q<StationDbRow>(db, 'SELECT id, house_name_th, game_type, plant_change FROM stations ORDER BY id'),
    now(),
  );
  const ss = await q<{
    station_id: number;
    plant_id: number;
    card_template_id: number | null;
    host_mascot: MascotId;
    name_th: string;
    scientific: string;
  }>(
    db,
    `SELECT ss.station_id, ss.plant_id, ss.card_template_id, ss.host_mascot, p.name_th, p.scientific
       FROM season_stations ss JOIN plants p ON p.id = ss.plant_id WHERE ss.season_id = ?`,
    [seasonId],
  );
  // the season before this one (by start) decides "(ใหม่)"
  const prev = await one<{ id: number }>(
    db,
    'SELECT p.id FROM seasons p JOIN seasons s ON s.id = ? WHERE p.id <> s.id AND (p.starts_at < s.starts_at OR (p.starts_at = s.starts_at AND p.id < s.id)) ORDER BY p.starts_at DESC, p.id DESC LIMIT 1',
    [seasonId],
  );
  const prevPlant = new Map<number, number>();
  if (prev)
    for (const r of await q<{ station_id: number; plant_id: number }>(
      db,
      'SELECT station_id, plant_id FROM season_stations WHERE season_id = ?',
      [prev.id],
    ))
      prevPlant.set(Number(r.station_id), Number(r.plant_id));
  const by = new Map(ss.map((r) => [Number(r.station_id), r]));
  const cards = await q<TemplateDbRow>(db, `${TEMPLATE_SQL} WHERE t.season_id = ? AND t.station_id IS NOT NULL`, [
    seasonId,
  ]);
  const out: AdminSeasonStation[] = [];
  for (const st of stations) {
    if (onlyStation != null && Number(st.id) !== onlyStation) continue;
    const r = by.get(Number(st.id));
    const card = r ? stationCard(cards, r) : undefined;
    out.push({
      station_id: Number(st.id),
      house_name_th: st.house_name_th,
      game: st.game_type,
      fallback_game: st.fallback_game,
      plant_change: st.plant_change,
      plant: r ? { id: Number(r.plant_id), name_th: r.name_th, scientific: r.scientific } : null,
      plant_is_new: !!r && prevPlant.has(Number(st.id)) && prevPlant.get(Number(st.id)) !== Number(r.plant_id),
      host_mascot: r?.host_mascot ?? null,
      template: card ? toSummary({ ...card, s_fallback: st.fallback_game }) : null,
    });
  }
  return out;
}

adminSeasonsRouter.get(
  '/admin/seasons/:id/stations',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    await requireSeason(getPool(), id);
    res.json(await seasonStations(getPool(), id));
  }),
);

const stationParams = z.object({
  id: z.coerce.number().int().positive(),
  stationId: z.coerce.number().int().positive(),
});
const stationBody = z
  .object({
    plant_id: z.number().int().positive().optional(),
    host_mascot: z.enum(MASCOT_IDS).optional(),
    art_ready: z.boolean().optional(),
  })
  .strict()
  .refine((b) => b.plant_id !== undefined || b.host_mascot !== undefined, { message: 'nothing to change' });

adminSeasonsRouter.put(
  '/admin/seasons/:id/stations/:stationId',
  ...staffSession(),
  ah(async (req, res) => {
    const { id, stationId } = parse(stationParams, req.params);
    const b = parse(stationBody, req.body);
    await tx(async (conn) => {
      const season = await requireSeason(conn, id, true);
      guardSeason(season.status, b.plant_id !== undefined ? 'structure' : 'content');
      const st = await one<StationDbRow>(
        conn,
        'SELECT id, house_name_th, game_type, plant_change FROM stations WHERE id = ?',
        [stationId],
      );
      if (!st) throw notFound('STATION_NOT_FOUND');
      const ss = await one<{
        station_id: number;
        plant_id: number;
        card_template_id: number | null;
        host_mascot: MascotId;
      }>(
        conn,
        'SELECT station_id, plant_id, card_template_id, host_mascot FROM season_stations WHERE season_id = ? AND station_id = ? FOR UPDATE',
        [id, stationId],
      );
      const payload: Record<string, unknown> = {
        before: ss
          ? { plant_id: Number(ss.plant_id), host_mascot: ss.host_mascot, card_template_id: ss.card_template_id }
          : null,
      };

      if (b.plant_id !== undefined && (!ss || Number(ss.plant_id) !== b.plant_id)) {
        if (st.plant_change === 'fixed' && ss)
          throw conflict(
            'PLANT_FIXED',
            'The game of this station is built for its plant: a new plant needs a new game',
          );
        if (st.plant_change === 'needs_art' && ss && !b.art_ready)
          throw conflict('NEEDS_ART', 'The game pictures of the new plant must be ready first (art_ready)');
        const plant = await one<{ id: number; default_role: CardKind }>(
          conn,
          'SELECT id, default_role FROM plants WHERE id = ?',
          [b.plant_id],
        );
        if (!plant) throw notFound('PLANT_NOT_FOUND');
        const used = await one<{ station_id: number }>(
          conn,
          'SELECT station_id FROM season_stations WHERE season_id = ? AND plant_id = ? AND station_id <> ?',
          [id, b.plant_id, stationId],
        );
        if (used)
          throw conflict('PLANT_IN_USE', 'The plant is already at another station this season', {
            station_id: Number(used.station_id),
          });

        const old = ss ? await stationTemplate(conn, id, ss) : null;
        const kind: CardKind = old?.kind ?? (plant.default_role === 'heritage' ? 'heritage' : 'hero');
        const cardNo = old?.card_no ?? `No.${String(stationId).padStart(2, '0')}/10`;
        const mascot = b.host_mascot ?? ss?.host_mascot ?? old?.host_mascot ?? 'pruk';
        const existing = await one<{ id: number }>(
          conn,
          'SELECT id FROM card_templates WHERE season_id = ? AND plant_id = ? AND kind = ?',
          [id, b.plant_id, kind],
        );
        let newId: number;
        if (existing) {
          newId = Number(existing.id);
          await exec(conn, 'UPDATE card_templates SET station_id = ?, card_no = ?, host_mascot = ? WHERE id = ?', [
            stationId,
            cardNo,
            mascot,
            newId,
          ]);
        } else {
          const r = await exec(
            conn,
            `INSERT INTO card_templates (season_id, plant_id, station_id, kind, card_no, host_mascot, translation_status)
             VALUES (?, ?, ?, ?, ?, ?, '{"en":"pending","zh":"pending"}')`,
            [id, b.plant_id, stationId, kind, cardNo, mascot],
          );
          newId = Number(r.insertId);
        }
        if (ss)
          await exec(
            conn,
            'UPDATE season_stations SET plant_id = ?, card_template_id = ?, host_mascot = ? WHERE season_id = ? AND station_id = ?',
            [b.plant_id, newId, mascot, id, stationId],
          );
        else
          await exec(
            conn,
            'INSERT INTO season_stations (season_id, station_id, plant_id, card_template_id, host_mascot) VALUES (?, ?, ?, ?, ?)',
            [id, stationId, b.plant_id, newId, mascot],
          );
        // the old station card: removed, or kept off the station when players already hold it (draft season in use)
        if (old && Number(old.id) !== newId) {
          const held = await one(
            conn,
            'SELECT 1 AS x FROM user_cards WHERE template_id = ? UNION SELECT 1 FROM quiz_answers WHERE template_id = ? LIMIT 1',
            [old.id, old.id],
          );
          const {
            p_name_th: _a,
            p_name_en: _b,
            p_name_zh: _c,
            p_location_th: _d,
            p_location_en: _e,
            p_location_zh: _f,
            p_scientific: _g,
            s_game: _h,
            s_fallback: _i,
            s_house_th: _j,
            s_plant_change: _k,
            season_status: _l,
            ...oldRow
          } = old;
          if (held) await exec(conn, 'UPDATE card_templates SET station_id = NULL WHERE id = ?', [old.id]);
          else await exec(conn, 'DELETE FROM card_templates WHERE id = ?', [old.id]);
          payload.old_card = { action: held ? 'detached' : 'deleted', row: oldRow };
        }
        payload.after = {
          plant_id: b.plant_id,
          card_template_id: newId,
          host_mascot: mascot,
          art_ready: b.art_ready ?? null,
        };
        await audit(conn, {
          actorType: 'staff',
          actorId: req.staff!.sub,
          action: 'season_station_plant',
          target: `season:${id}:station:${stationId}`,
          payload,
        });
        return;
      }
      if (!ss) throw bad('PLANT_REQUIRED', 'Choose the plant of the station first');
      if (b.host_mascot !== undefined && b.host_mascot !== ss.host_mascot) {
        await exec(conn, 'UPDATE season_stations SET host_mascot = ? WHERE season_id = ? AND station_id = ?', [
          b.host_mascot,
          id,
          stationId,
        ]);
        if (ss.card_template_id != null)
          await exec(conn, 'UPDATE card_templates SET host_mascot = ? WHERE id = ?', [
            b.host_mascot,
            ss.card_template_id,
          ]);
        payload.after = { host_mascot: b.host_mascot };
        await audit(conn, {
          actorType: 'staff',
          actorId: req.staff!.sub,
          action: 'season_station_mascot',
          target: `season:${id}:station:${stationId}`,
          payload,
        });
      }
    });
    const [row] = await seasonStations(getPool(), id, stationId);
    res.json(row);
  }),
);

// ── plants ────────────────────────────────────────────────────────────────────────────────────────────────

adminSeasonsRouter.get(
  '/admin/plants',
  ...staffSession(),
  ah(async (_req, res) => {
    res.json((await q<any>(getPool(), 'SELECT * FROM plants ORDER BY id')).map(toPlant));
  }),
);

const opt = (n: number) =>
  z
    .string()
    .trim()
    .max(n)
    .nullable()
    .optional()
    .transform((v) => (v === '' ? null : (v ?? null)));
export const plantFields = {
  name_th: z.string().trim().min(1).max(120),
  name_en: opt(120),
  name_zh: opt(120),
  scientific: z.string().trim().min(1).max(160),
  family: opt(80),
  status_iucn: opt(30),
  cites: opt(30),
  element: z.enum(['forest', 'water', 'dry']).nullable().optional(),
  location_th: opt(160),
  location_en: opt(160),
  location_zh: opt(160),
};
const plantCreate = z
  .object({ ...plantFields, default_role: z.enum(['hero', 'explorer', 'knowledge', 'heritage', 'secret']) })
  .strict();

adminSeasonsRouter.post(
  '/admin/plants',
  ...staffSession(),
  ah(async (req, res) => {
    const b = parse(plantCreate, req.body);
    const id = await tx(async (conn) => {
      const dup = await one<{ id: number }>(conn, 'SELECT id FROM plants WHERE scientific = ? LIMIT 1', [b.scientific]);
      if (dup) throw conflict('PLANT_EXISTS', 'A plant with this scientific name exists', { id: Number(dup.id) });
      const next = Number(
        (await one<{ n: number }>(conn, 'SELECT COALESCE(MAX(id), 0) + 1 AS n FROM plants FOR UPDATE'))!.n,
      );
      const cols = ['id', ...Object.keys(b)];
      await exec(conn, `INSERT INTO plants (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, [
        next,
        ...Object.values(b).map((v) => v ?? null),
      ]);
      await audit(conn, {
        actorType: 'staff',
        actorId: req.staff!.sub,
        action: 'plant_create',
        target: `plant:${next}`,
        payload: b,
      });
      return next;
    });
    res.status(201).json(toPlant(await one(getPool(), 'SELECT * FROM plants WHERE id = ?', [id])));
  }),
);
