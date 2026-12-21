import {
  CONFIG_TARGETS,
  GAME_IDS,
  defaultGameBlock,
  nextBangkokMidnight,
  stationIdOf,
  validateGameConfig,
  withReference,
} from '@bcq/shared';
import type { ConfigIssue, ConfigTarget, GameConfig, GameId, GameReference, Settings } from '@bcq/shared';
import type { PoolConnection } from 'mysql2/promise';
import { exec, getPool, json, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { bad, conflict, forbidden, notFound } from '../../lib/errors';
import { now } from '../../lib/time';
import { loadSettings } from '../../settings';
import { fallbackOptions } from '../stations/service';

export interface ConfigVersion {
  id: number;
  target: ConfigTarget;
  version_no: number;
  config: GameConfig;
  effective_at: Date;
  cancelled_at: Date | null;
  source_version_id: number | null;
  note: string | null;
  created_by: number | null;
  created_at: Date;
}

export interface DraftRow {
  target: ConfigTarget;
  config: GameConfig;
  base_version_no: number;
  revision: number;
  updated_by: number | null;
  updated_at: Date;
}

export type Effective = 'now' | 'midnight';

interface VersionDbRow {
  id: number;
  target: string;
  version_no: number;
  config: unknown;
  effective_at: Date;
  cancelled_at: Date | null;
  source_version_id: number | null;
  note: string | null;
  created_by: number | null;
  created_at: Date;
}

interface DraftDbRow {
  target: string;
  config: unknown;
  base_version_no: number | null;
  revision: number;
  updated_by: number | null;
  updated_at: Date;
}

interface CacheEntry {
  version: ConfigVersion;
  from: number;
  until: number;
  expires: number;
}

interface Locked {
  latest: ConfigVersion;
  nextNo: number;
  pending: ConfigVersion | null;
}

const BOOTSTRAP_EFFECTIVE_AT = new Date('2000-01-01T00:00:00.000Z');
const BOOTSTRAP_NOTE = 'ย้ายจากค่าเดิม';
const EXPLORER_GAME: GameId = 'explorer_lens';
const CACHE_TTL_MS = 60_000;
const NOTE_MAX = 255;

const VERSION_COLS =
  'id, target, version_no, config, effective_at, cancelled_at, source_version_id, note, created_by, created_at';
const DRAFT_COLS = 'target, config, base_version_no, revision, updated_by, updated_at';

const cache = new Map<ConfigTarget, CacheEntry>();

export function clearConfigCache(): void {
  cache.clear();
}

function toTarget(v: string): ConfigTarget {
  const t = CONFIG_TARGETS.find((c) => c === v);
  if (!t) throw new Error(`unknown config target ${v}`);
  return t;
}

function toGame(v: string): GameId {
  const g = GAME_IDS.find((c) => c === v);
  if (!g) throw new Error(`unknown game ${v}`);
  return g;
}

function parseConfig(v: unknown): GameConfig {
  const cfg = json<GameConfig | null>(v, null);
  if (!cfg) throw new Error('game config row has no config');
  return cfg;
}

const idOrNull = (v: number | null) => (v == null ? null : Number(v));

function toVersion(r: VersionDbRow): ConfigVersion {
  return {
    id: Number(r.id),
    target: toTarget(r.target),
    version_no: Number(r.version_no),
    config: parseConfig(r.config),
    effective_at: new Date(r.effective_at),
    cancelled_at: r.cancelled_at == null ? null : new Date(r.cancelled_at),
    source_version_id: idOrNull(r.source_version_id),
    note: r.note,
    created_by: idOrNull(r.created_by),
    created_at: new Date(r.created_at),
  };
}

function toDraft(r: DraftDbRow): DraftRow {
  return {
    target: toTarget(r.target),
    config: parseConfig(r.config),
    base_version_no: Number(r.base_version_no ?? 0),
    revision: Number(r.revision),
    updated_by: idOrNull(r.updated_by),
    updated_at: new Date(r.updated_at),
  };
}

async function bootstrapConfig(db: Db, target: ConfigTarget, s: Settings): Promise<GameConfig> {
  const stationId = stationIdOf(target);
  let game = EXPLORER_GAME;
  let fallback: GameId | null = null;
  if (stationId !== null) {
    const st = await one<{ game_type: string; fallback_game: string | null }>(
      db,
      'SELECT game_type, fallback_game FROM stations WHERE id = ?',
      [stationId],
    );
    if (!st) throw notFound('TARGET_NOT_FOUND');
    game = toGame(st.game_type);
    fallback = st.fallback_game == null ? null : toGame(st.fallback_game);
  }
  const difficulty: GameConfig['difficulty'] = {};
  const step_rules: GameConfig['step_rules'] = {};
  for (const g of fallback === null ? [game] : [game, fallback]) {
    const def = defaultGameBlock(g);
    difficulty[g] = s.difficulty[g] ?? def.difficulty;
    step_rules[g] = s.step_rules[g] ?? def.step_rule;
  }
  return { game, fallback_game: fallback, difficulty, step_rules };
}

export async function versionByNo(db: Db, target: ConfigTarget, versionNo: number): Promise<ConfigVersion | null> {
  const r = await one<VersionDbRow>(
    db,
    `SELECT ${VERSION_COLS} FROM game_config_versions WHERE target = ? AND version_no = ?`,
    [target, versionNo],
  );
  return r ? toVersion(r) : null;
}

export async function versionsPage(
  db: Db,
  target: ConfigTarget,
  before: number | undefined,
  limit: number,
): Promise<{ versions: ConfigVersion[]; hasMore: boolean }> {
  const rows = await q<VersionDbRow>(
    db,
    `SELECT ${VERSION_COLS} FROM game_config_versions
      WHERE target = ? ${before === undefined ? '' : 'AND version_no < ?'} ORDER BY version_no DESC LIMIT ?`,
    before === undefined ? [target, limit + 1] : [target, before, limit + 1],
  );
  return { versions: rows.slice(0, limit).map(toVersion), hasMore: rows.length > limit };
}

export async function versionById(db: Db, id: number): Promise<ConfigVersion | null> {
  const r = await one<VersionDbRow>(db, `SELECT ${VERSION_COLS} FROM game_config_versions WHERE id = ?`, [id]);
  return r ? toVersion(r) : null;
}

export async function versionsByIds(db: Db, ids: number[]): Promise<Map<number, ConfigVersion>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const rows = await q<VersionDbRow>(db, `SELECT ${VERSION_COLS} FROM game_config_versions WHERE id IN (?)`, [unique]);
  return new Map(rows.map((r) => [Number(r.id), toVersion(r)]));
}

export async function pinnedVersion(
  db: Db,
  target: ConfigTarget,
  versionId: number | null,
  at: Date,
): Promise<ConfigVersion> {
  if (versionId !== null) {
    const v = await versionById(db, versionId);
    if (v && v.target === target) return v;
  }
  return liveConfig(db, target, at);
}

export async function firstVersion(db: Db, target: ConfigTarget): Promise<ConfigVersion> {
  const found = await versionByNo(db, target, 1);
  if (found) return found;
  const pool = getPool();
  const cfg = await bootstrapConfig(pool, target, await loadSettings(pool));
  await exec(
    pool,
    `INSERT IGNORE INTO game_config_versions (target, version_no, config, effective_at, note, created_by, created_at)
     VALUES (?, 1, ?, ?, ?, NULL, ?)`,
    [target, JSON.stringify(cfg), BOOTSTRAP_EFFECTIVE_AT, BOOTSTRAP_NOTE, now()],
  );
  const made = await versionByNo(pool, target, 1);
  if (!made) throw notFound('TARGET_NOT_FOUND');
  return made;
}

export async function liveConfig(db: Db, target: ConfigTarget, at: Date): Promise<ConfigVersion> {
  const t = at.getTime();
  const hit = cache.get(target);
  if (hit && hit.expires > Date.now() && t >= hit.from && t < hit.until) return hit.version;
  const r = await one<VersionDbRow>(
    db,
    `SELECT ${VERSION_COLS} FROM game_config_versions
      WHERE target = ? AND effective_at <= ? AND cancelled_at IS NULL ORDER BY version_no DESC LIMIT 1`,
    [target, at],
  );
  const version = r ? toVersion(r) : await firstVersion(db, target);
  const next = await one<{ next: Date | null }>(
    db,
    `SELECT MIN(effective_at) AS next FROM game_config_versions
      WHERE target = ? AND version_no > ? AND cancelled_at IS NULL`,
    [target, version.version_no],
  );
  cache.set(target, {
    version,
    from: version.effective_at.getTime(),
    until: next?.next == null ? Infinity : new Date(next.next).getTime(),
    expires: Date.now() + CACHE_TTL_MS,
  });
  return version;
}

export async function pendingVersion(db: Db, target: ConfigTarget, at: Date): Promise<ConfigVersion | null> {
  const r = await one<VersionDbRow>(
    db,
    `SELECT ${VERSION_COLS} FROM game_config_versions
      WHERE target = ? AND effective_at > ? AND cancelled_at IS NULL ORDER BY version_no DESC LIMIT 1`,
    [target, at],
  );
  return r ? toVersion(r) : null;
}

export async function getDraft(db: Db, target: ConfigTarget): Promise<DraftRow | null> {
  const r = await one<DraftDbRow>(db, `SELECT ${DRAFT_COLS} FROM game_config_drafts WHERE target = ?`, [target]);
  return r ? toDraft(r) : null;
}

export async function discardDraft(target: ConfigTarget): Promise<boolean> {
  return write(target, async (conn) => {
    await lockTarget(conn, target, now());
    const r = await exec(conn, 'DELETE FROM game_config_drafts WHERE target = ?', [target]);
    return r.affectedRows > 0;
  });
}

export async function referenceBlocks(
  db: Db,
  target: ConfigTarget,
  games: readonly GameId[],
  at: Date,
): Promise<GameReference> {
  const out: GameReference = {};
  if (!games.length) return out;
  const rows = await q<{ target: string; config: unknown }>(
    db,
    `SELECT v.target, v.config FROM game_config_versions v
       JOIN (SELECT target, MAX(version_no) AS n FROM game_config_versions
              WHERE effective_at <= ? AND cancelled_at IS NULL GROUP BY target) m
         ON m.target = v.target AND m.n = v.version_no`,
    [at],
  );
  const live = new Map(rows.map((r) => [r.target, parseConfig(r.config)]));
  let s: Settings | null = null;
  for (const t of CONFIG_TARGETS) {
    if (t === target) continue;
    if (games.every((g) => out[g])) break;
    let cfg = live.get(t);
    if (!cfg) {
      s ??= await loadSettings(db);
      cfg = await bootstrapConfig(db, t, s);
    }
    for (const g of games) {
      const difficulty = cfg.difficulty[g];
      const step_rule = cfg.step_rules[g];
      if (!out[g] && difficulty && step_rule) out[g] = { difficulty, step_rule };
    }
  }
  for (const g of games) out[g] ??= defaultGameBlock(g);
  return out;
}

export function referenceGames(base: GameConfig, games: readonly (GameId | null)[]): GameId[] {
  const out = new Set<GameId>();
  for (const g of games) if (g !== null && g !== base.game && !(base.difficulty[g] && base.step_rules[g])) out.add(g);
  return [...out];
}

async function prepare(
  db: Db,
  target: ConfigTarget,
  cfg: GameConfig,
  base: GameConfig,
  game: GameId,
  at: Date,
): Promise<GameConfig> {
  const ref = await referenceBlocks(db, target, referenceGames(base, [cfg.fallback_game]), at);
  const difficulty: GameConfig['difficulty'] = {};
  const step_rules: GameConfig['step_rules'] = {};
  for (const g of cfg.fallback_game === null ? [cfg.game] : [cfg.game, cfg.fallback_game]) {
    const d = cfg.difficulty[g] ?? ref[g]?.difficulty;
    const r = cfg.step_rules[g] ?? ref[g]?.step_rule;
    if (d) difficulty[g] = d;
    if (r) step_rules[g] = r;
  }
  const prepared: GameConfig = { game: cfg.game, fallback_game: cfg.fallback_game, difficulty, step_rules };
  const checkBase = withReference(base, ref);

  const stationId = stationIdOf(target);
  const issues: ConfigIssue[] = [];
  if (prepared.game !== game) issues.push({ path: 'game', code: 'locked', message: 'เกมหลักของจุดนี้เปลี่ยนจากหน้านี้ไม่ได้' });
  issues.push(...validateGameConfig(prepared, checkBase, stationId === null ? [] : fallbackOptions(stationId)).issues);
  if (!issues.some((i) => i.path === 'fallback_game')) {
    if (stationId !== null && prepared.fallback_game === null)
      issues.push({ path: 'fallback_game', code: 'missing', message: 'ต้องเลือกเกมสำรอง' });
    else if (prepared.fallback_game !== null && prepared.fallback_game === prepared.game)
      issues.push({ path: 'fallback_game', code: 'bad_fallback', message: 'เกมสำรองต้องไม่ใช่เกมหลัก' });
  }
  if (issues.length) throw bad('CONFIG_INVALID', 'Game config is invalid', { issues });
  return prepared;
}

function canonicalJson(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x,
  );
}

async function mustKeepRules(db: Db, target: ConfigTarget, cfg: GameConfig, base: GameConfig, at: Date): Promise<void> {
  const games = GAME_IDS.filter((g) => cfg.step_rules[g]);
  const ref = await referenceBlocks(
    db,
    target,
    games.filter((g) => !base.step_rules[g]),
    at,
  );
  for (const g of games) {
    const usual = base.step_rules[g] ?? ref[g]?.step_rule;
    if (canonicalJson(cfg.step_rules[g]) !== canonicalJson(usual)) throw forbidden('ADMIN_ONLY');
  }
}

async function lockTarget(conn: PoolConnection, target: ConfigTarget, at: Date): Promise<Locked> {
  const first = await one<{ id: number }>(
    conn,
    'SELECT id FROM game_config_versions WHERE target = ? AND version_no = 1 FOR UPDATE',
    [target],
  );
  if (!first) throw notFound('TARGET_NOT_FOUND');
  const latest = await one<VersionDbRow>(
    conn,
    `SELECT ${VERSION_COLS} FROM game_config_versions
      WHERE target = ? AND cancelled_at IS NULL ORDER BY version_no DESC LIMIT 1`,
    [target],
  );
  const max = await one<{ n: number | null }>(
    conn,
    'SELECT MAX(version_no) AS n FROM game_config_versions WHERE target = ?',
    [target],
  );
  if (!latest) throw notFound('TARGET_NOT_FOUND');
  const l = toVersion(latest);
  return {
    latest: l,
    nextNo: Number(max?.n ?? 0) + 1,
    pending: l.effective_at.getTime() > at.getTime() ? l : null,
  };
}

async function mustVersion(db: Db, id: number): Promise<ConfigVersion> {
  const v = await versionById(db, id);
  if (!v) throw new Error(`game config version ${id} vanished`);
  return v;
}

async function write<T>(target: ConfigTarget, fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  await firstVersion(getPool(), target);
  try {
    return await tx(fn);
  } finally {
    clearConfigCache();
  }
}

const pendingExists = (p: ConfigVersion) =>
  conflict('PENDING_EXISTS', 'Another version is waiting to take effect', {
    version_no: p.version_no,
    effective_at: p.effective_at.toISOString(),
  });

const effectiveAt = (effective: Effective, at: Date) => (effective === 'now' ? at : nextBangkokMidnight(at));

async function insertVersion(
  conn: PoolConnection,
  v: {
    target: ConfigTarget;
    versionNo: number;
    config: GameConfig;
    effectiveAt: Date;
    sourceId: number | null;
    note: string | null;
    staffId: number;
    at: Date;
  },
): Promise<number> {
  const r = await exec(
    conn,
    `INSERT INTO game_config_versions
       (target, version_no, config, effective_at, source_version_id, note, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      v.target,
      v.versionNo,
      JSON.stringify(v.config),
      v.effectiveAt,
      v.sourceId,
      v.note == null ? null : v.note.slice(0, NOTE_MAX),
      v.staffId,
      v.at,
    ],
  );
  return Number(r.insertId);
}

export async function saveDraft(
  target: ConfigTarget,
  cfg: GameConfig,
  revision: number | null,
  staffId: number,
  at: Date,
  keepRules = false,
): Promise<DraftRow> {
  return write(target, async (conn) => {
    const { latest } = await lockTarget(conn, target, at);
    const current = await getDraft(conn, target);
    if (revision === null ? current !== null : current?.revision !== revision)
      throw conflict('DRAFT_CHANGED', 'The draft was changed by someone else', { draft: current });
    const baseNo = current ? current.base_version_no : latest.version_no;
    const base = baseNo === latest.version_no ? latest : ((await versionByNo(conn, target, baseNo)) ?? latest);
    const prepared = await prepare(conn, target, cfg, base.config, latest.config.game, at);
    if (keepRules) await mustKeepRules(conn, target, prepared, base.config, at);
    if (current) {
      await exec(
        conn,
        `UPDATE game_config_drafts SET config = ?, revision = revision + 1, updated_by = ?, updated_at = ?
          WHERE target = ?`,
        [JSON.stringify(prepared), staffId, at, target],
      );
    } else {
      await exec(
        conn,
        `INSERT INTO game_config_drafts (target, config, base_version_no, revision, updated_by, updated_at)
         VALUES (?, ?, ?, 1, ?, ?)`,
        [target, JSON.stringify(prepared), baseNo, staffId, at],
      );
    }
    const saved = await getDraft(conn, target);
    if (!saved) throw new Error(`draft of ${target} vanished`);
    return saved;
  });
}

export async function publishDraft(
  target: ConfigTarget,
  baseVersionNo: number,
  revision: number,
  effective: Effective,
  note: string | null,
  staffId: number,
  at: Date,
  keepRules = false,
): Promise<ConfigVersion> {
  return write(target, async (conn) => {
    const { latest, nextNo, pending } = await lockTarget(conn, target, at);
    const versionChanged = () =>
      conflict('VERSION_CHANGED', 'Another version was published after this draft was made', {
        version_no: latest.version_no,
      });
    if (baseVersionNo !== latest.version_no) throw versionChanged();
    const draft = await getDraft(conn, target);
    if (!draft) throw conflict('DRAFT_CHANGED', 'There is no draft to publish', { draft: null });
    if (draft.base_version_no !== latest.version_no) throw versionChanged();
    if (draft.revision !== revision)
      throw conflict('DRAFT_CHANGED', 'The draft was changed by someone else', { draft });
    if (pending) throw pendingExists(pending);
    const config = await prepare(conn, target, draft.config, latest.config, latest.config.game, at);
    if (keepRules) await mustKeepRules(conn, target, config, latest.config, at);
    const when = effectiveAt(effective, at);
    const id = await insertVersion(conn, {
      target,
      versionNo: nextNo,
      config,
      effectiveAt: when,
      sourceId: null,
      note,
      staffId,
      at,
    });
    await exec(conn, 'DELETE FROM game_config_drafts WHERE target = ?', [target]);
    await audit(conn, {
      actorType: 'staff',
      actorId: staffId,
      action: 'game_config_publish',
      target,
      payload: { version_no: nextNo, effective_at: when.toISOString() },
    });
    return mustVersion(conn, id);
  });
}

export async function reuseVersion(
  target: ConfigTarget,
  versionNo: number,
  effective: Effective,
  note: string | null,
  staffId: number,
  at: Date,
  keepRules = false,
): Promise<ConfigVersion> {
  return write(target, async (conn) => {
    const { latest, nextNo, pending } = await lockTarget(conn, target, at);
    const source = await versionByNo(conn, target, versionNo);
    if (!source) throw notFound('VERSION_NOT_FOUND');
    if (pending) throw pendingExists(pending);
    await prepare(conn, target, source.config, source.config, latest.config.game, at);
    if (keepRules) await mustKeepRules(conn, target, source.config, latest.config, at);
    const when = effectiveAt(effective, at);
    const id = await insertVersion(conn, {
      target,
      versionNo: nextNo,
      config: source.config,
      effectiveAt: when,
      sourceId: source.id,
      note,
      staffId,
      at,
    });
    await audit(conn, {
      actorType: 'staff',
      actorId: staffId,
      action: 'game_config_reuse',
      target,
      payload: { version_no: nextNo, source_version_no: source.version_no, effective_at: when.toISOString() },
    });
    return mustVersion(conn, id);
  });
}

export async function cancelVersion(
  target: ConfigTarget,
  versionNo: number,
  staffId: number,
  at: Date,
  keepRules = false,
): Promise<ConfigVersion> {
  return write(target, async (conn) => {
    await lockTarget(conn, target, at);
    const v = await versionByNo(conn, target, versionNo);
    if (!v) throw notFound('VERSION_NOT_FOUND');
    if (v.cancelled_at !== null || v.effective_at.getTime() <= at.getTime())
      throw conflict('NOT_PENDING', 'Only a version that has not taken effect yet can be cancelled', {
        version_no: v.version_no,
      });
    if (keepRules) {
      const live = await liveConfig(conn, target, at);
      await mustKeepRules(conn, target, v.config, live.config, at);
    }
    await exec(conn, 'UPDATE game_config_versions SET cancelled_at = ?, cancelled_by = ? WHERE id = ?', [
      at,
      staffId,
      v.id,
    ]);
    await audit(conn, {
      actorType: 'staff',
      actorId: staffId,
      action: 'game_config_cancel',
      target,
      payload: { version_no: v.version_no },
    });
    return mustVersion(conn, v.id);
  });
}
