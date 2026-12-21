// AdminReview logic (docs/08 AdminReview, 04 §6 §10): flagged plays held off the leaderboard and reported names.
//
// Plays: a flagged play (review_status 'pending') keeps its card and GP but holds its run off the boards.
//   ok   → 'confirmed' (the run shows again).
//   void → 'voided' (docs/08 "ตัด = ไม่ขึ้นอันดับ"); every reader already skips voided plays (run score, stations
//          passed, best step). Docs are silent on GP and cards, so the safe choice (DECISIONS.md): in the same
//          transaction the play's GP is taken back with a new ledger row, run bonuses that are no longer due are
//          taken back too, and the card this play made falls back to the best other result (else step 0). The
//          ledger is never updated or deleted; reversals never take the balance below 0 (the rest is reported as
//          uncollected). The reversal rows are reason 'staff_adjust' (the player's GP history shows their note:
//          a plain Thai line, never the reviewer's own note, which stays in the audit log). The plays row keeps
//          what it paid (gp_awarded): a record of the play, not a balance.
// Names: keep → status 'ok'; replace → a random safe name, status 'replaced'. Reports are closed with the reviewer.
// Every decision: audit_log row in the transaction, then clearLeaderboardCache().
import type { PoolConnection } from 'mysql2/promise';
import type {
  AdminReviewCounts,
  AdminReviewName,
  AdminReviewNameResult,
  AdminReviewPlay,
  AdminReviewPlayResult,
  CardKind,
  ConfigTarget,
  GameId,
  Mode,
  ReviewListStatus,
  ReviewNameKind,
  Settings,
  Tier,
} from '@bcq/shared';
import {
  atkFor,
  isNicknameClean,
  randomNickname,
  runScore,
  shouldUpgrade,
  targetOfStation,
  tierForStep,
  withGameConfig,
  zonedDate,
} from '@bcq/shared';
import { exec, getPool, json, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { conflict, notFound } from '../../lib/errors';
import { addGp, balance, lockUser } from '../../lib/ledger';
import { now } from '../../lib/time';
import { tz } from '../../settings';
import { computeRunScore } from '../cards/service';
import { firstVersion, versionsByIds, type ConfigVersion } from '../game-config/service';
import { clearLeaderboardCache } from '../leaderboard/service';
import { limitSeconds, theoreticalMax } from '../plays/service';
import { stationsTotal } from '../runs/service';

export const PLAY_VOID_REF = 'play_void';
export const BONUS_VOID_REF = { complete_bonus: 'void_complete_bonus', perfect_bonus: 'void_perfect_bonus' } as const;

const hhmm = (d: Date, zone: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
const iso = (d: Date | string) => new Date(d).toISOString();

// ── counts ──────────────────────────────────────────────────────────────────────────────────

export async function reviewCounts(db: Db): Promise<AdminReviewCounts> {
  const r = await one<{ plays: number; names: number }>(
    db,
    `SELECT (SELECT COUNT(*) FROM plays WHERE review_status = 'pending') AS plays,
            (SELECT COUNT(DISTINCT CASE WHEN reported_user IS NOT NULL THEN CONCAT('u', reported_user) ELSE CONCAT('g', reported_group) END)
               FROM name_reports WHERE status = 'pending') AS names`,
  );
  return { plays: Number(r?.plays ?? 0), names: Number(r?.names ?? 0) };
}

// ── plays ───────────────────────────────────────────────────────────────────────────────────

interface PlayDbRow {
  id: number;
  user_id: number;
  run_id: number;
  station_id: number | null;
  spot_id: number | null;
  spot_code: string | null;
  game_type: string;
  is_fallback: number;
  play_mode: Mode;
  raw_score: string | number;
  step: number;
  atk: number | null;
  tier: Tier;
  gp_awarded: number;
  duration_ms: number;
  events_digest: unknown;
  flag_reason: string | null;
  review_status: 'pending' | 'confirmed' | 'voided';
  reviewed_at: Date | null;
  reviewer: string | null;
  created_at: Date;
  config_version_id: number | null;
  nickname: string;
  age_group: 'adult' | 'under15';
  nickname_status: 'ok' | 'reported' | 'replaced';
  run_mode: Mode;
  run_date: string;
  run_score: number;
  group_id: number | null;
  group_kind: 'team' | 'school' | null;
  group_name: string | null;
}

const PLAY_SELECT = `
  SELECT p.id, p.user_id, p.run_id, p.station_id, p.spot_id, e.code AS spot_code, p.game_type, p.is_fallback, p.play_mode,
         p.raw_score, p.step, p.atk, p.tier, p.gp_awarded, p.duration_ms, p.events_digest, p.flag_reason, p.review_status,
         p.reviewed_at, su.display_name AS reviewer, p.created_at, p.config_version_id,
         u.nickname, u.age_group, u.nickname_status,
         r.play_mode AS run_mode, DATE_FORMAT(r.play_date, '%Y-%m-%d') AS run_date, r.run_score,
         g.id AS group_id, g.kind AS group_kind, g.group_name
    FROM plays p
    JOIN users u ON u.id = p.user_id
    JOIN runs r ON r.id = p.run_id
    LEFT JOIN player_groups g ON g.id = r.group_id
    LEFT JOIN explore_spots e ON e.id = p.spot_id
    LEFT JOIN staff_users su ON su.id = p.reviewed_by`;

/** Run score without one play (what a void leaves), same rule as cards/service computeRunScore. */
async function runScoreWithout(db: Db, runId: number, playId: number, mode: Mode, s: Settings): Promise<number> {
  const rows = await q<{ spot_id: number | null; atk: number }>(
    db,
    `SELECT station_id, spot_id, MAX(atk) AS atk FROM plays
      WHERE run_id = ? AND id <> ? AND atk IS NOT NULL AND review_status <> 'voided' GROUP BY station_id, spot_id`,
    [runId, playId],
  );
  return runScore(
    rows.map((r) => ({ kind: (r.spot_id != null ? 'explorer' : 'hero') as CardKind, atk: Number(r.atk) })),
    mode,
    s.atk_table,
  );
}

/** Numeric entries of the events digest (client_play_id and nested values left out). */
function digestNumbers(v: unknown): Record<string, number> {
  const d = json<Record<string, unknown>>(v, {}) ?? {};
  const out: Record<string, number> = {};
  for (const [k, x] of Object.entries(d)) if (typeof x === 'number' && Number.isFinite(x)) out[k] = x;
  return out;
}

async function notesFor(db: Db, action: string, targets: string[]): Promise<Map<string, string | null>> {
  const m = new Map<string, string | null>();
  if (!targets.length) return m;
  const rows = await q<{ target: string; payload: unknown }>(
    db,
    'SELECT target, payload FROM audit_log WHERE action = ? AND target IN (?) ORDER BY id',
    [action, targets],
  );
  for (const r of rows) m.set(r.target, json<{ note?: string | null }>(r.payload, {})?.note ?? null);
  return m;
}

async function playVersions(db: Db, rows: PlayDbRow[]): Promise<ConfigVersion[]> {
  const pinned = await versionsByIds(
    db,
    rows.flatMap((r) => (r.config_version_id == null ? [] : [Number(r.config_version_id)])),
  );
  const first = new Map<ConfigTarget, ConfigVersion>();
  const out: ConfigVersion[] = [];
  for (const r of rows) {
    const target: ConfigTarget = r.station_id == null ? 'explorer' : targetOfStation(Number(r.station_id));
    const v = r.config_version_id == null ? undefined : pinned.get(Number(r.config_version_id));
    if (v) {
      out.push(v);
      continue;
    }
    let v1 = first.get(target);
    if (!v1) {
      v1 = await firstVersion(db, target);
      first.set(target, v1);
    }
    out.push(v1);
  }
  return out;
}

async function toReviewPlay(
  db: Db,
  r: PlayDbRow,
  s: Settings,
  note: string | null,
  version: ConfigVersion,
): Promise<AdminReviewPlay> {
  const zone = tz(s);
  const created = new Date(r.created_at);
  const versioned = withGameConfig(s, version.config);
  const params = versioned.difficulty?.[r.game_type]?.[r.play_mode] ?? {};
  const status = r.review_status;
  return {
    id: Number(r.id),
    status,
    player: { id: Number(r.user_id), nickname: r.nickname, age_group: r.age_group, nickname_status: r.nickname_status },
    run: {
      id: Number(r.run_id),
      mode: r.run_mode,
      play_date: r.run_date,
      run_score: Number(r.run_score),
      run_score_without:
        status === 'voided'
          ? Number(r.run_score)
          : await runScoreWithout(db, Number(r.run_id), Number(r.id), r.run_mode, s),
      group: r.group_id != null ? { id: Number(r.group_id), kind: r.group_kind!, name: r.group_name ?? '' } : null,
    },
    station_id: r.station_id == null ? null : Number(r.station_id),
    spot: r.spot_id == null ? null : { id: Number(r.spot_id), code: r.spot_code ?? '' },
    game_type: r.game_type,
    is_fallback: !!Number(r.is_fallback),
    raw_score: Number(r.raw_score),
    step: Number(r.step),
    atk: r.atk == null ? null : Number(r.atk),
    tier: r.tier,
    gp_awarded: Number(r.gp_awarded),
    duration_ms: Number(r.duration_ms),
    flags: (r.flag_reason ?? '')
      .split(',')
      .map((f) => f.trim())
      .filter(Boolean),
    digest: digestNumbers(r.events_digest),
    limit_seconds: limitSeconds(params),
    theoretical_max: theoreticalMax(versioned.step_rules?.[r.game_type as GameId], params),
    created_at: iso(created),
    created_date: zonedDate(created, zone),
    created_time: hhmm(created, zone),
    reviewed: status === 'pending' || !r.reviewed_at ? null : { by: r.reviewer, at: iso(r.reviewed_at), note },
  };
}

export async function listPlays(
  db: Db,
  s: Settings,
  o: { status: ReviewListStatus; page: number; perPage: number },
): Promise<{ items: AdminReviewPlay[]; total: number }> {
  const where = o.status === 'pending' ? "p.review_status = 'pending'" : "p.review_status IN ('confirmed','voided')";
  // done = reviewed flagged plays (a play is only ever reviewed after a flag)
  const order = o.status === 'pending' ? 'p.created_at ASC, p.id ASC' : 'p.reviewed_at DESC, p.id DESC';
  const total = await one<{ n: number }>(db, `SELECT COUNT(*) AS n FROM plays p WHERE ${where}`);
  const rows = await q<PlayDbRow>(db, `${PLAY_SELECT} WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`, [
    o.perPage,
    (o.page - 1) * o.perPage,
  ]);
  const notes =
    o.status === 'done'
      ? await notesFor(
          db,
          'review_play',
          rows.map((r) => `play:${r.id}`),
        )
      : new Map<string, string | null>();
  const versions = await playVersions(db, rows);
  const items: AdminReviewPlay[] = [];
  for (const [i, r] of rows.entries()) {
    items.push(await toReviewPlay(db, r, s, notes.get(`play:${r.id}`) ?? null, versions[i]));
  }
  return { items, total: Number(total?.n ?? 0) };
}

interface CardDbRow {
  id: number;
  template_id: number;
  season_id: number;
  best_step: number | null;
  atk: number | null;
  tier: Tier | null;
  best_play_id: number | null;
  kind: CardKind;
}

/**
 * The card made by a voided play falls back to the best other (not voided) result of the same player for the same
 * card in the season — same station (or explorer spot) — else to step 0 of the play's mode.
 */
async function rollBackCard(
  conn: PoolConnection,
  p: { id: number; user_id: number; station_id: number | null; spot_id: number | null; play_mode: Mode },
  seasonId: number,
  s: Settings,
): Promise<{
  after: NonNullable<AdminReviewPlayResult['card']>;
  before: { step: number | null; atk: number | null; tier: Tier | null };
} | null> {
  const card = await one<CardDbRow>(
    conn,
    `SELECT uc.id, uc.template_id, uc.season_id, uc.best_step, uc.atk, uc.tier, uc.best_play_id, t.kind
       FROM user_cards uc JOIN card_templates t ON t.id = uc.template_id
      WHERE uc.user_id = ? AND uc.best_play_id = ? FOR UPDATE`,
    [p.user_id, p.id],
  );
  if (!card) return null; // a later play already made a better card (or the card came from elsewhere)
  const col = p.station_id != null ? 'station_id' : 'spot_id';
  const others = await q<{ id: number; run_id: number; step: number; atk: number | null; tier: Tier }>(
    conn,
    `SELECT p2.id, p2.run_id, p2.step, p2.atk, p2.tier
       FROM plays p2 JOIN runs r2 ON r2.id = p2.run_id
      WHERE p2.user_id = ? AND r2.season_id = ? AND p2.${col} = ? AND p2.id <> ? AND p2.review_status <> 'voided'
      ORDER BY p2.id`,
    [p.user_id, seasonId, p.station_id ?? p.spot_id, p.id],
  );
  // same rule as the upgrade: keep the first play that beats every earlier one
  let best: (typeof others)[number] | null = null;
  for (const o of others) {
    if (
      shouldUpgrade(best ? { atk: best.atk == null ? null : Number(best.atk), step: Number(best.step) } : null, {
        atk: o.atk == null ? null : Number(o.atk),
        step: Number(o.step),
      })
    )
      best = o;
  }
  let next: { step: number; atk: number | null; tier: Tier; playId: number | null; runId: number | null };
  if (best) {
    next = {
      step: Number(best.step),
      atk: best.atk == null ? null : Number(best.atk),
      tier: best.tier,
      playId: Number(best.id),
      runId: Number(best.run_id),
    };
  } else if (card.kind === 'heritage') {
    next = { step: 0, atk: null, tier: 'heritage', playId: null, runId: null };
  } else {
    next = {
      step: 0,
      atk: atkFor(0, p.play_mode, s.atk_table),
      tier: tierForStep(0, s.step_to_tier),
      playId: null,
      runId: null,
    };
  }
  await exec(
    conn,
    'UPDATE user_cards SET best_step = ?, atk = ?, tier = ?, best_play_id = ?, run_id = ? WHERE id = ?',
    [next.step, next.atk, next.tier, next.playId, next.runId, card.id],
  );
  return {
    after: { id: Number(card.id), step: next.step, atk: next.atk, tier: next.tier },
    before: {
      step: card.best_step == null ? null : Number(card.best_step),
      atk: card.atk == null ? null : Number(card.atk),
      tier: card.tier,
    },
  };
}

/** Run bonuses still held (given and not taken back) that are no longer due once the play is voided. */
async function bonusesNoLongerDue(
  conn: PoolConnection,
  userId: number,
  runId: number,
): Promise<{ reason: 'complete_bonus' | 'perfect_bonus'; delta: number }[]> {
  const steps = await q<{ best: number }>(
    conn,
    `SELECT MAX(step) AS best FROM plays WHERE run_id = ? AND station_id IS NOT NULL AND review_status <> 'voided' GROUP BY station_id`,
    [runId],
  );
  const total = await stationsTotal(conn);
  const complete = steps.length >= total;
  const perfect = complete && steps.every((r) => Number(r.best) >= 10);
  const out: { reason: 'complete_bonus' | 'perfect_bonus'; delta: number }[] = [];
  for (const reason of ['complete_bonus', 'perfect_bonus'] as const) {
    if (reason === 'complete_bonus' ? complete : perfect) continue;
    const given = await one<{ s: number | null }>(
      conn,
      "SELECT SUM(delta) AS s FROM gp_ledger WHERE user_id = ? AND reason = ? AND ref_type = 'run' AND ref_id = ?",
      [userId, reason, runId],
    );
    const back = await one<{ id: number }>(
      conn,
      'SELECT id FROM gp_ledger WHERE user_id = ? AND ref_type = ? AND ref_id = ? LIMIT 1',
      [userId, BONUS_VOID_REF[reason], runId],
    );
    const g = Number(given?.s ?? 0);
    if (g > 0 && !back) out.push({ reason, delta: g });
  }
  return out;
}

export async function decidePlay(
  playId: number,
  decision: 'ok' | 'void',
  note: string | null,
  staffId: number,
  s: Settings,
): Promise<AdminReviewPlayResult> {
  const at = now();
  const db = getPool();
  const head = await one<{ run_id: number }>(db, 'SELECT run_id FROM plays WHERE id = ?', [playId]);
  if (!head) throw notFound('PLAY_NOT_FOUND');
  const out = await tx(async (conn) => {
    // same lock order as POST /plays (run first), then the play and the player's balance
    const run = await one<{
      id: number;
      user_id: number;
      season_id: number;
      play_mode: Mode;
      completed_at: Date | null;
      status: string;
    }>(conn, 'SELECT id, user_id, season_id, play_mode, completed_at, status FROM runs WHERE id = ? FOR UPDATE', [
      head.run_id,
    ]);
    const p = await one<{
      id: number;
      user_id: number;
      run_id: number;
      station_id: number | null;
      spot_id: number | null;
      play_mode: Mode;
      step: number;
      atk: number | null;
      tier: Tier;
      gp_awarded: number;
      flag_reason: string | null;
      review_status: string;
    }>(
      conn,
      'SELECT id, user_id, run_id, station_id, spot_id, play_mode, step, atk, tier, gp_awarded, flag_reason, review_status FROM plays WHERE id = ? FOR UPDATE',
      [playId],
    );
    if (!p || !run) throw notFound('PLAY_NOT_FOUND');
    if (p.review_status !== 'pending')
      throw conflict('ALREADY_REVIEWED', 'This play was already reviewed', { status: p.review_status });
    const userId = Number(p.user_id);
    const runId = Number(run.id);
    const base = {
      play_id: playId,
      user_id: userId,
      run_id: runId,
      station_id: p.station_id == null ? null : Number(p.station_id),
      spot_id: p.spot_id == null ? null : Number(p.spot_id),
      flags: p.flag_reason,
      step: Number(p.step),
      atk: p.atk == null ? null : Number(p.atk),
      gp_awarded: Number(p.gp_awarded),
      note,
    };

    if (decision === 'ok') {
      await exec(conn, "UPDATE plays SET review_status = 'confirmed', reviewed_by = ?, reviewed_at = ? WHERE id = ?", [
        staffId,
        at,
        playId,
      ]);
      const score = await computeRunScore(conn, runId, run.play_mode, s);
      await audit(conn, {
        actorType: 'staff',
        actorId: staffId,
        action: 'review_play',
        target: `play:${playId}`,
        payload: { ...base, decision: 'ok', run_score: score },
      });
      return {
        status: 'confirmed' as const,
        run_score: score,
        gp_reversed: 0,
        gp_uncollected: 0,
        bonuses_reversed: [],
        card: null,
      };
    }

    // void
    await exec(conn, "UPDATE plays SET review_status = 'voided', reviewed_by = ?, reviewed_at = ? WHERE id = ?", [
      staffId,
      at,
      playId,
    ]);
    const scoreBefore = await one<{ run_score: number }>(conn, 'SELECT run_score FROM runs WHERE id = ?', [runId]);
    const score = await computeRunScore(conn, runId, run.play_mode, s);
    const due = await bonusesNoLongerDue(conn, userId, runId);
    const stillComplete = (await stationsPassed(conn, runId)) >= (await stationsTotal(conn));
    await exec(conn, `UPDATE runs SET run_score = ?${stillComplete ? '' : ', completed_at = NULL'} WHERE id = ?`, [
      score,
      runId,
    ]);

    const rolled = await rollBackCard(conn, p, Number(run.season_id), s);
    const card = rolled?.after ?? null;

    // GP: the play's own GP, then the bonuses no longer due; never below a 0 balance
    await lockUser(conn, userId);
    const refunded = run.status === 'refunded';
    let room = Math.max(0, await balance(conn, userId));
    let reversed = 0;
    let uncollected = 0;
    const where = p.station_id != null ? `สถานี ${p.station_id}` : 'จุดสำรวจ';
    const take = (want: number) => {
      const got = Math.min(want, room);
      room -= got;
      reversed += got;
      uncollected += want - got;
      return got;
    };
    const playBack = refunded ? 0 : take(Math.max(0, Number(p.gp_awarded)));
    if (playBack > 0) {
      await addGp(conn, {
        userId,
        delta: -playBack,
        reason: 'staff_adjust',
        refType: PLAY_VOID_REF,
        refId: playId,
        seasonId: Number(run.season_id),
        staffId,
        note: `ตัดคะแนนผลเล่นที่ผิดปกติ (${where})`,
      });
    }
    const bonusesReversed: ('complete_bonus' | 'perfect_bonus')[] = [];
    for (const b of refunded ? [] : due) {
      const got = take(b.delta);
      // nothing to take (balance 0): no ledger row; the audit row still lists the bonus as no longer due
      if (got > 0) {
        await addGp(conn, {
          userId,
          delta: -got,
          reason: 'staff_adjust',
          refType: BONUS_VOID_REF[b.reason],
          refId: runId,
          seasonId: Number(run.season_id),
          staffId,
          note: b.reason === 'complete_bonus' ? 'ตัดคะแนน: คืนโบนัสครบทุกสถานี' : 'ตัดคะแนน: คืนโบนัสเต็มทุกสถานี',
        });
      }
      bonusesReversed.push(b.reason);
    }
    await audit(conn, {
      actorType: 'staff',
      actorId: staffId,
      action: 'review_play',
      target: `play:${playId}`,
      payload: {
        ...base,
        decision: 'void',
        run_score_before: Number(scoreBefore?.run_score ?? 0),
        run_score: score,
        run_completed_cleared: !stillComplete && run.completed_at != null,
        gp_reversed: reversed,
        gp_uncollected: uncollected,
        bonuses_reversed: bonusesReversed,
        card_before: rolled?.before ?? null,
        card,
      },
    });
    return {
      status: 'voided' as const,
      run_score: score,
      gp_reversed: reversed,
      gp_uncollected: uncollected,
      bonuses_reversed: bonusesReversed,
      card,
    };
  });
  clearLeaderboardCache();
  return { ok: true, id: playId, ...out, counts: await reviewCounts(db) };
}

async function stationsPassed(conn: Db, runId: number): Promise<number> {
  const r = await one<{ n: number }>(
    conn,
    "SELECT COUNT(DISTINCT station_id) AS n FROM plays WHERE run_id = ? AND station_id IS NOT NULL AND review_status <> 'voided'",
    [runId],
  );
  return Number(r?.n ?? 0);
}

// ── names ───────────────────────────────────────────────────────────────────────────────────

interface ReportAgg {
  target: number;
  n: number;
  reporters: number;
  first_at: Date;
  last_at: Date;
  reasons: string | null;
}

const REASON_SEP = '\n';

function toNameItem(
  kind: ReviewNameKind,
  a: ReportAgg,
  t: {
    name: string;
    status: AdminReviewName['status'];
    group_kind?: 'team' | 'school' | null;
    age_group?: 'adult' | 'under15' | null;
  },
  zone: string,
): AdminReviewName {
  const last = new Date(a.last_at);
  return {
    kind,
    id: Number(a.target),
    name: t.name,
    group_kind: t.group_kind ?? null,
    age_group: t.age_group ?? null,
    status: t.status,
    reports: Number(a.n),
    reporters: Number(a.reporters),
    reasons: [
      ...new Set(
        (a.reasons ?? '')
          .split(REASON_SEP)
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ].slice(0, 5),
    first_report_at: iso(a.first_at),
    last_report_at: iso(last),
    last_report_date: zonedDate(last, zone),
    last_report_time: hhmm(last, zone),
    reviewed: null,
  };
}

const aggSql = (col: 'reported_user' | 'reported_group') => `
  SELECT ${col} AS target, COUNT(*) AS n, COUNT(DISTINCT reported_by) AS reporters, MIN(created_at) AS first_at, MAX(created_at) AS last_at,
         GROUP_CONCAT(DISTINCT reason ORDER BY reason SEPARATOR '\n') AS reasons
    FROM name_reports WHERE status = 'pending' AND ${col} IS NOT NULL GROUP BY ${col}`;

async function pendingNames(db: Db, zone: string): Promise<AdminReviewName[]> {
  const users = await q<
    ReportAgg & { nickname: string; nickname_status: AdminReviewName['status']; age_group: 'adult' | 'under15' }
  >(
    db,
    `SELECT a.*, u.nickname, u.nickname_status, u.age_group FROM (${aggSql('reported_user')}) a JOIN users u ON u.id = a.target`,
  );
  const groups = await q<
    ReportAgg & { group_name: string; name_status: AdminReviewName['status']; kind: 'team' | 'school' }
  >(
    db,
    `SELECT a.*, g.group_name, g.name_status, g.kind FROM (${aggSql('reported_group')}) a JOIN player_groups g ON g.id = a.target`,
  );
  const items = [
    ...users.map((u) =>
      toNameItem('user', u, { name: u.nickname, status: u.nickname_status, age_group: u.age_group }, zone),
    ),
    ...groups.map((g) =>
      toNameItem('group', g, { name: g.group_name, status: g.name_status, group_kind: g.kind }, zone),
    ),
  ];
  return items.sort((a, b) => a.first_report_at.localeCompare(b.first_report_at) || a.id - b.id);
}

interface NameAuditPayload {
  kind: ReviewNameKind;
  id: number;
  decision: 'keep' | 'replace';
  old_name: string;
  new_name: string;
  reports: number;
  reporters: number;
  reasons: string[];
  first_report_at: string;
  last_report_at: string;
  group_kind: 'team' | 'school' | null;
  age_group: 'adult' | 'under15' | null;
  note: string | null;
}

/** Done names = the review_name audit rows (who, when, old/new name), newest first. */
async function doneNames(
  db: Db,
  zone: string,
  o: { page: number; perPage: number },
): Promise<{ items: AdminReviewName[]; total: number }> {
  const total = await one<{ n: number }>(db, "SELECT COUNT(*) AS n FROM audit_log WHERE action = 'review_name'");
  const rows = await q<{ payload: unknown; created_at: Date; reviewer: string | null }>(
    db,
    `SELECT a.payload, a.created_at, su.display_name AS reviewer
       FROM audit_log a LEFT JOIN staff_users su ON su.id = a.actor_id AND a.actor_type = 'staff'
      WHERE a.action = 'review_name' ORDER BY a.id DESC LIMIT ? OFFSET ?`,
    [o.perPage, (o.page - 1) * o.perPage],
  );
  const items = rows.map((r) => {
    const p = json<NameAuditPayload>(r.payload, {} as NameAuditPayload);
    const last = new Date(p.last_report_at ?? r.created_at);
    const item: AdminReviewName = {
      kind: p.kind,
      id: Number(p.id),
      name: p.new_name,
      group_kind: p.group_kind ?? null,
      age_group: p.age_group ?? null,
      status: p.decision === 'replace' ? 'replaced' : 'ok',
      reports: Number(p.reports ?? 0),
      reporters: Number(p.reporters ?? 0),
      reasons: p.reasons ?? [],
      first_report_at: p.first_report_at ?? iso(last),
      last_report_at: iso(last),
      last_report_date: zonedDate(last, zone),
      last_report_time: hhmm(last, zone),
      reviewed: {
        decision: p.decision,
        by: r.reviewer,
        at: iso(r.created_at),
        old_name: p.decision === 'replace' ? p.old_name : null,
        note: p.note ?? null,
      },
    };
    return item;
  });
  return { items, total: Number(total?.n ?? 0) };
}

export async function listNames(
  db: Db,
  s: Settings,
  o: { status: ReviewListStatus; page: number; perPage: number },
): Promise<{ items: AdminReviewName[]; total: number }> {
  const zone = tz(s);
  if (o.status === 'done') return doneNames(db, zone, o);
  const all = await pendingNames(db, zone);
  return { items: all.slice((o.page - 1) * o.perPage, o.page * o.perPage), total: all.length };
}

/** settings.nickname_words = { adj: string[], noun: string[] } when staff set one (not in the seed). */
function wordsFrom(s: Settings): { adj: string[]; noun: string[] } | null {
  const w = (s as unknown as Record<string, unknown>).nickname_words as { adj?: unknown; noun?: unknown } | undefined;
  const list = (v: unknown) =>
    Array.isArray(v)
      ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '' && isNicknameClean(x))
      : [];
  const adj = list(w?.adj);
  const noun = list(w?.noun);
  return adj.length && noun.length ? { adj, noun } : null;
}

/** A random safe name: "<adj><noun><10–99>" (settings words or the shared list); groups get "ทีม…" / "กลุ่ม…". */
export function randomSafeName(
  s: Settings,
  kind: ReviewNameKind,
  groupKind: 'team' | 'school' | null,
  rnd: () => number = Math.random,
): string {
  const words = wordsFrom(s);
  let base = words
    ? `${words.adj[Math.floor(rnd() * words.adj.length)]}${words.noun[Math.floor(rnd() * words.noun.length)]}${Math.floor(rnd() * 90 + 10)}`
    : randomNickname(rnd);
  if (!isNicknameClean(base)) base = randomNickname(rnd);
  const name = kind === 'group' ? `${groupKind === 'school' ? 'กลุ่ม' : 'ทีม'}${base}` : base;
  return [...name].slice(0, 40).join('');
}

export async function decideName(
  kind: ReviewNameKind,
  id: number,
  decision: 'keep' | 'replace',
  note: string | null,
  staffId: number,
  s: Settings,
): Promise<AdminReviewNameResult> {
  const at = now();
  const col = kind === 'user' ? 'reported_user' : 'reported_group';
  const out = await tx(async (conn) => {
    const t =
      kind === 'user'
        ? await one<{ name: string; status: string; age_group: 'adult' | 'under15'; group_kind: null }>(
            conn,
            'SELECT nickname AS name, nickname_status AS status, age_group, NULL AS group_kind FROM users WHERE id = ? FOR UPDATE',
            [id],
          )
        : await one<{ name: string; status: string; age_group: null; group_kind: 'team' | 'school' }>(
            conn,
            'SELECT group_name AS name, name_status AS status, NULL AS age_group, kind AS group_kind FROM player_groups WHERE id = ? FOR UPDATE',
            [id],
          );
    if (!t) throw notFound('NAME_NOT_FOUND');
    const agg = await one<ReportAgg>(conn, `SELECT * FROM (${aggSql(col)}) a WHERE a.target = ?`, [id]);
    if (!agg || !Number(agg.n)) throw conflict('NOTHING_PENDING', 'No pending report for this name');
    const status = decision === 'keep' ? 'ok' : 'replaced';
    const name = decision === 'keep' ? t.name : randomSafeName(s, kind, t.group_kind, Math.random);
    if (kind === 'user')
      await exec(conn, 'UPDATE users SET nickname = ?, nickname_status = ? WHERE id = ?', [name, status, id]);
    else await exec(conn, 'UPDATE player_groups SET group_name = ?, name_status = ? WHERE id = ?', [name, status, id]);
    const closed = await exec(
      conn,
      `UPDATE name_reports SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE ${col} = ? AND status = 'pending'`,
      [decision === 'keep' ? 'kept' : 'replaced', staffId, at, id],
    );
    const item = toNameItem(
      kind,
      agg,
      { name: t.name, status: t.status as AdminReviewName['status'], group_kind: t.group_kind, age_group: t.age_group },
      tz(s),
    );
    const payload: NameAuditPayload = {
      kind,
      id,
      decision,
      old_name: t.name,
      new_name: name,
      reports: item.reports,
      reporters: item.reporters,
      reasons: item.reasons,
      first_report_at: item.first_report_at,
      last_report_at: item.last_report_at,
      group_kind: t.group_kind ?? null,
      age_group: t.age_group ?? null,
      note,
    };
    await audit(conn, {
      actorType: 'staff',
      actorId: staffId,
      action: 'review_name',
      target: `${kind}:${id}`,
      payload,
    });
    return { status: status as 'ok' | 'replaced', name, old_name: t.name, reports: closed.affectedRows };
  });
  clearLeaderboardCache();
  return { ok: true, kind, id, ...out, counts: await reviewCounts(getPool()) };
}
