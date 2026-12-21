import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  CONFIG_TARGETS,
  GAME_IDS,
  MODES,
  PARAM_SPECS,
  stationIdOf,
  validateGameConfig,
  withReference,
} from '@bcq/shared';
import type {
  AdminConfigDraft,
  AdminConfigStat,
  AdminConfigVersion,
  AdminGameConfigCard,
  AdminGameConfigDetail,
  AdminGameConfigListRow,
  ConfigTarget,
  GameConfig,
  GameId,
  Mode,
} from '@bcq/shared';
import { getPool, one, q, type Db } from '../../db';
import { AppError, ah, forbidden, notFound } from '../../lib/errors';
import { parse } from '../../lib/http';
import { now } from '../../lib/time';
import { fallbackOptions } from '../stations/service';
import { isTester, staffSession } from '../admin/staff';
import { completeCardIds } from '../admin-cards/service';
import * as self from './index';
import {
  cancelVersion,
  discardDraft,
  getDraft,
  liveConfig,
  pendingVersion,
  publishDraft,
  referenceBlocks,
  referenceGames,
  reuseVersion,
  saveDraft,
  versionByNo,
  versionsPage,
} from './service';
import type { ConfigVersion, DraftRow } from './service';

export const gameConfigRouter = Router();

export function canManageGameConfig(role: 'admin' | 'staff'): boolean {
  return role === 'admin' || role === 'staff';
}

const EXPLORER_NAME = 'โหมดสำรวจ';
const VERSIONS_DEFAULT = 20;
const VERSIONS_MAX = 50;

gameConfigRouter.use('/admin/game-config', ...staffSession(), (req: Request, _res: Response, next: NextFunction) => {
  const role = req.staff?.role;
  if (!role || !self.canManageGameConfig(role)) return next(forbidden('FORBIDDEN'));
  next();
});

const targetParam = z.object({ target: z.string() });
const versionParams = z.object({ target: z.string(), no: z.coerce.number().int().positive() });

function targetOf(raw: string): ConfigTarget {
  const t = CONFIG_TARGETS.find((c) => c === raw);
  if (!t) throw notFound('TARGET_NOT_FOUND');
  return t;
}

const gameId = z.enum(GAME_IDS);
const params = z.record(z.string(), z.union([z.number(), z.string(), z.boolean(), z.null()]));
const modeTable = z.object({ easy: params, medium: params, hard: params }).strict();
const modeThresholds = z
  .object({ easy: z.array(z.number()), medium: z.array(z.number()), hard: z.array(z.number()) })
  .strict();
const stepRule = z.discriminatedUnion('type', [
  z.object({ type: z.literal('thresholds'), thresholds: modeThresholds, note: z.string().optional() }).strict(),
  z.object({ type: z.literal('count'), max: z.number() }).strict(),
  z.object({ type: z.literal('ratio'), of: z.number() }).strict(),
  z.object({ type: z.literal('ratio_of_param'), param: z.string() }).strict(),
  z.object({ type: z.literal('per_level'), per_level: z.number() }).strict(),
  z.object({ type: z.literal('accuracy'), note: z.string().optional() }).strict(),
  z
    .object({
      type: z.literal('moves_time'),
      par_moves: z.record(z.string(), z.number()).optional(),
      par_seconds: z.number().optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('levels_hearts_time'),
      weights: z.object({ levels: z.number(), hearts: z.number(), time: z.number() }).strict(),
    })
    .strict(),
  z.object({ type: z.literal('steadiness'), shots: z.number() }).strict(),
  z.object({ type: z.literal('in_range_ratio') }).strict(),
]);

const configBody = z
  .object({
    game: gameId,
    fallback_game: gameId.nullable(),
    difficulty: z.record(z.string(), modeTable),
    step_rules: z.record(z.string(), stepRule),
  })
  .strict();

const draftBody = z.object({ config: configBody, revision: z.number().int().min(1).nullable() }).strict();

const note = z
  .string()
  .trim()
  .max(255)
  .optional()
  .transform((v) => (v ? v : null));
const effective = z.enum(['now', 'midnight']);
const publishBody = z
  .object({ base_version_no: z.number().int().min(0), revision: z.number().int().min(1), effective, note })
  .strict();
const reuseBody = z.object({ effective, note }).strict();

const versionsQuery = z.object({
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(VERSIONS_MAX).default(VERSIONS_DEFAULT),
});

function asGameConfig(c: z.infer<typeof configBody>): GameConfig {
  const difficulty: GameConfig['difficulty'] = {};
  for (const g of GAME_IDS) {
    const t = c.difficulty[g];
    if (t) difficulty[g] = t;
  }
  const step_rules: GameConfig['step_rules'] = {};
  for (const g of GAME_IDS) {
    const r = c.step_rules[g];
    if (r) step_rules[g] = r;
  }
  return { game: c.game, fallback_game: c.fallback_game, difficulty, step_rules };
}

const iso = (d: Date) => d.toISOString();

async function staffNames(db: Db, ids: (number | null)[]): Promise<Map<number, string>> {
  const want = [...new Set(ids.filter((i): i is number => i !== null))];
  if (!want.length) return new Map();
  const rows = await q<{ id: number; display_name: string }>(
    db,
    'SELECT id, display_name FROM staff_users WHERE id IN (?)',
    [want],
  );
  return new Map(rows.map((r) => [Number(r.id), r.display_name]));
}

async function sourceNos(db: Db, ids: (number | null)[]): Promise<Map<number, number>> {
  const want = [...new Set(ids.filter((i): i is number => i !== null))];
  if (!want.length) return new Map();
  const rows = await q<{ id: number; version_no: number }>(
    db,
    'SELECT id, version_no FROM game_config_versions WHERE id IN (?)',
    [want],
  );
  return new Map(rows.map((r) => [Number(r.id), Number(r.version_no)]));
}

async function versionsOut(db: Db, list: ConfigVersion[]): Promise<AdminConfigVersion[]> {
  const names = await staffNames(
    db,
    list.map((v) => v.created_by),
  );
  const sources = await sourceNos(
    db,
    list.map((v) => v.source_version_id),
  );
  return list.map((v) => ({
    version_no: v.version_no,
    config: v.config,
    effective_at: iso(v.effective_at),
    cancelled_at: v.cancelled_at === null ? null : iso(v.cancelled_at),
    note: v.note,
    created_by_name: v.created_by === null ? null : (names.get(v.created_by) ?? null),
    created_at: iso(v.created_at),
    source_version_no: v.source_version_id === null ? null : (sources.get(v.source_version_id) ?? null),
  }));
}

async function draftOut(db: Db, target: ConfigTarget, d: DraftRow): Promise<AdminConfigDraft> {
  const names = await staffNames(db, [d.updated_by]);
  const base = await versionByNo(db, target, d.base_version_no);
  const stationId = stationIdOf(target);
  const options = stationId === null ? [] : fallbackOptions(stationId);
  const reference = base
    ? await referenceBlocks(db, target, referenceGames(base.config, [d.config.fallback_game, ...options]), now())
    : {};
  const warnings = base ? validateGameConfig(d.config, withReference(base.config, reference), options).warnings : [];
  return {
    config: d.config,
    base_version_no: d.base_version_no,
    revision: d.revision,
    updated_by_name: d.updated_by === null ? null : (names.get(d.updated_by) ?? null),
    updated_at: iso(d.updated_at),
    warnings,
    reference,
  };
}

async function withDraftDetails<T>(db: Db, target: ConfigTarget, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof AppError && err.code === 'DRAFT_CHANGED') {
      const current = await getDraft(db, target);
      throw new AppError(err.code, err.status, err.message, {
        draft: current ? await draftOut(db, target, current) : null,
      });
    }
    throw err;
  }
}

async function nameOf(db: Db, target: ConfigTarget): Promise<string> {
  const stationId = stationIdOf(target);
  if (stationId === null) return EXPLORER_NAME;
  const r = await one<{ house_name_th: string }>(db, 'SELECT house_name_th FROM stations WHERE id = ?', [stationId]);
  if (!r) throw notFound('TARGET_NOT_FOUND');
  return r.house_name_th;
}

gameConfigRouter.get(
  '/admin/game-config',
  ah(async (_req, res) => {
    const db = getPool();
    const at = now();
    const stations = await q<{ id: number; house_name_th: string; active: number; force_fallback: number }>(
      db,
      'SELECT id, house_name_th, active, force_fallback FROM stations',
    );
    const byId = new Map(stations.map((s) => [Number(s.id), s]));
    const drafts = await q<{ target: string }>(db, 'SELECT target FROM game_config_drafts');
    const hasDraft = new Set(drafts.map((d) => d.target));
    const rows: AdminGameConfigListRow[] = [];
    for (const target of CONFIG_TARGETS) {
      const live = await liveConfig(db, target, at);
      const pending = await pendingVersion(db, target, at);
      const stationId = stationIdOf(target);
      const st = stationId === null ? undefined : byId.get(stationId);
      rows.push({
        target,
        name_th: stationId === null ? EXPLORER_NAME : (st?.house_name_th ?? target),
        game: live.config.game,
        fallback_game: live.config.fallback_game,
        live_version_no: live.version_no,
        pending: pending ? { version_no: pending.version_no, effective_at: iso(pending.effective_at) } : null,
        has_draft: hasDraft.has(target),
        active: st ? Number(st.active) === 1 : true,
        force_fallback: st ? Number(st.force_fallback) === 1 : false,
      });
    }
    res.json(rows);
  }),
);

async function statsFor(db: Db, live: ConfigVersion): Promise<AdminGameConfigDetail['stats']> {
  const prev = await one<{ id: number; version_no: number }>(
    db,
    `SELECT id, version_no FROM game_config_versions
      WHERE target = ? AND version_no < ? AND cancelled_at IS NULL ORDER BY version_no DESC LIMIT 1`,
    [live.target, live.version_no],
  );
  const ids = prev ? [live.id, Number(prev.id)] : [live.id];
  const nos = new Map<number, number>([[live.id, live.version_no]]);
  if (prev) nos.set(Number(prev.id), Number(prev.version_no));
  const rows = await q<{ config_version_id: number; play_mode: Mode; plays: number; avg_step: number }>(
    db,
    `SELECT config_version_id, play_mode, COUNT(*) AS plays, AVG(step) AS avg_step FROM plays
      WHERE config_version_id IN (?) AND review_status <> 'voided' GROUP BY config_version_id, play_mode`,
    [ids],
  );
  const out: Record<number, Partial<Record<Mode, AdminConfigStat>>> = {};
  for (const id of ids) out[nos.get(id)!] = {};
  for (const r of rows) {
    const no = nos.get(Number(r.config_version_id));
    if (no === undefined || !MODES.includes(r.play_mode)) continue;
    out[no]![r.play_mode] = { plays: Number(r.plays), avg_step: Math.round(Number(r.avg_step) * 10) / 10 };
  }
  return out;
}

async function cardFor(db: Db, stationId: number | null): Promise<AdminGameConfigCard | null> {
  if (stationId === null) return null;
  const r = await one<{ template_id: number | null; plant_name_th: string }>(
    db,
    `SELECT t.id AS template_id, p.name_th AS plant_name_th
       FROM season_stations ss
       JOIN plants p ON p.id = ss.plant_id
       LEFT JOIN card_templates t ON t.id = COALESCE(ss.card_template_id,
            (SELECT t2.id FROM card_templates t2
              WHERE t2.season_id = ss.season_id AND t2.plant_id = ss.plant_id AND t2.station_id = ss.station_id LIMIT 1))
      WHERE ss.station_id = ? AND ss.season_id = (SELECT id FROM seasons ORDER BY starts_at DESC, id DESC LIMIT 1)`,
    [stationId],
  );
  if (!r || r.template_id === null) return null;
  const id = Number(r.template_id);
  return { template_id: id, plant_name_th: r.plant_name_th, complete: (await completeCardIds(db, [id])).has(id) };
}

gameConfigRouter.get(
  '/admin/game-config/:target',
  ah(async (req, res) => {
    const target = targetOf(parse(targetParam, req.params).target);
    const db = getPool();
    const at = now();
    const name_th = await nameOf(db, target);
    const live = await liveConfig(db, target, at);
    const pending = await pendingVersion(db, target, at);
    const draft = await getDraft(db, target);
    const stationId = stationIdOf(target);
    const options = stationId === null ? [] : fallbackOptions(stationId);
    const games = new Set<GameId>([live.config.game, ...options]);
    for (const c of [live.config, pending?.config, draft?.config]) {
      if (!c) continue;
      games.add(c.game);
      if (c.fallback_game) games.add(c.fallback_game);
    }
    const specs: AdminGameConfigDetail['specs'] = {};
    for (const g of games) specs[g] = PARAM_SPECS[g];
    const [liveOut, pendingOut] = await versionsOut(db, pending ? [live, pending] : [live]);
    const detail: AdminGameConfigDetail = {
      target,
      name_th,
      live: liveOut!,
      pending: pending ? (pendingOut ?? null) : null,
      draft: draft ? await draftOut(db, target, draft) : null,
      specs,
      fallback_options: options,
      stats: await statsFor(db, live),
      card: await cardFor(db, stationId),
    };
    res.json(detail);
  }),
);

gameConfigRouter.get(
  '/admin/game-config/:target/versions',
  ah(async (req, res) => {
    const target = targetOf(parse(targetParam, req.params).target);
    const { before, limit } = parse(versionsQuery, req.query);
    const db = getPool();
    await nameOf(db, target);
    const page = await versionsPage(db, target, before, limit);
    res.json({ versions: await versionsOut(db, page.versions), has_more: page.hasMore });
  }),
);

gameConfigRouter.put(
  '/admin/game-config/:target/draft',
  ah(async (req, res) => {
    const target = targetOf(parse(targetParam, req.params).target);
    const body = parse(draftBody, req.body);
    const db = getPool();
    const saved = await withDraftDetails(db, target, () =>
      saveDraft(target, asGameConfig(body.config), body.revision, req.staff!.sub, now(), !isTester(req)),
    );
    res.json(await draftOut(db, target, saved));
  }),
);

gameConfigRouter.delete(
  '/admin/game-config/:target/draft',
  ah(async (req, res) => {
    const target = targetOf(parse(targetParam, req.params).target);
    await nameOf(getPool(), target);
    await discardDraft(target);
    res.json({ ok: true });
  }),
);

gameConfigRouter.post(
  '/admin/game-config/:target/publish',
  ah(async (req, res) => {
    const target = targetOf(parse(targetParam, req.params).target);
    const body = parse(publishBody, req.body);
    const db = getPool();
    const made = await withDraftDetails(db, target, () =>
      publishDraft(
        target,
        body.base_version_no,
        body.revision,
        body.effective,
        body.note,
        req.staff!.sub,
        now(),
        !isTester(req),
      ),
    );
    res.json((await versionsOut(db, [made]))[0]);
  }),
);

gameConfigRouter.post(
  '/admin/game-config/:target/versions/:no/reuse',
  ah(async (req, res) => {
    const p = parse(versionParams, req.params);
    const target = targetOf(p.target);
    const body = parse(reuseBody, req.body);
    const made = await reuseVersion(target, p.no, body.effective, body.note, req.staff!.sub, now(), !isTester(req));
    res.json((await versionsOut(getPool(), [made]))[0]);
  }),
);

gameConfigRouter.post(
  '/admin/game-config/:target/versions/:no/cancel',
  ah(async (req, res) => {
    const p = parse(versionParams, req.params);
    const target = targetOf(p.target);
    const done = await cancelVersion(target, p.no, req.staff!.sub, now(), !isTester(req));
    res.json((await versionsOut(getPool(), [done]))[0]);
  }),
);
