// POST /plays (03 §4, 04 §2–§6 §10): the server scores a finished station game with the shared rule functions,
// keeps the best card, pays only the GP above the best result of the run at that station, updates the run score,
// completes the run and gives run bonuses — all in one transaction with the run row locked.
// Idempotent on client_play_id (offline queue retries): the id is kept in plays.events_digest (JSON, no new column).
import type { PoolConnection } from 'mysql2/promise';
import type { DifficultyParams, GameId, Lang, Mode, PlayRequest, PlayResponse, Settings, StepRule } from '@bcq/shared';
import {
  playsLeft,
  plausibilityFlags,
  replayDelta,
  scorePlay,
  shouldUpgrade,
  targetOfStation,
  withGameConfig,
} from '@bcq/shared';
import { exec, getPool, one, tx, type Db } from '../../db';
import { AppError, bad, conflict, notFound } from '../../lib/errors';
import { addGp, balance } from '../../lib/ledger';
import { now, today } from '../../lib/time';
import { settings } from '../../settings';
import { checkCheckin } from '../checkins/service';
import { pinnedVersion } from '../game-config/service';
import { stationsDone, stationsTotal } from '../runs/service';
import { stationFallback, stationRow } from '../stations/service';
import {
  buildCard,
  ownedCard,
  plantById,
  seasonById,
  templateById,
  templateForPlant,
  type TemplateRow,
} from '../stations/content';
import { awardBonuses, bonusesFor, computeRunScore, quizState, upsertPlayCard } from '../cards/service';

/** Device clocks drift: a start up to this much in the future / before the check-in is tolerated (technical, not a rule). */
export const CLOCK_SKEW_MS = 2 * 60_000;

/** Optional contract fields this server adds to PlayResponse. */
export type PlayResponseOut = PlayResponse &
  Required<Pick<PlayResponse, 'run_just_completed' | 'card_id' | 'flag_reason'>>;

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Time limit of a game in seconds from its difficulty params (fb_quiz: questions × seconds each), else null. */
export function limitSeconds(p: DifficultyParams): number | null {
  const sec = num(p.seconds);
  if (sec) return sec;
  const each = num(p.seconds_each);
  const n = num(p.questions);
  return each && n ? each * n : null;
}

/** Highest raw score a game can report: only rules whose raw value is a real maximum (things to find, levels). */
export function theoreticalMax(rule: StepRule | undefined, p: DifficultyParams): number | null {
  if (!rule) return null;
  if (rule.type === 'count') return rule.max;
  if (rule.type === 'per_level') return num(p.levels);
  return null;
}

export const findByClientId = async (db: Db, userId: number, clientPlayId: string) => {
  const r = await one<{ id: number }>(
    db,
    "SELECT id FROM plays WHERE user_id = ? AND JSON_UNQUOTE(JSON_EXTRACT(events_digest, '$.client_play_id')) = ? ORDER BY id LIMIT 1",
    [userId, clientPlayId],
  );
  return r ? Number(r.id) : null;
};

const checkinError = (reason: 'NOT_FOUND' | 'WRONG_USER' | 'CHECKIN_EXPIRED' | 'RUN_EXPIRED'): AppError => {
  if (reason === 'CHECKIN_EXPIRED')
    return conflict('CHECKIN_EXPIRED', 'The check-in has expired: scan the station QR again');
  if (reason === 'RUN_EXPIRED') return conflict('RUN_EXPIRED', 'The run has expired');
  return bad('CHECKIN_INVALID', 'Check-in token is not valid');
};

/** The station card template of a season (season_stations link, else the plant's template at that station). */
async function stationTemplate(db: Db, seasonId: number, stationId: number): Promise<{ tpl: TemplateRow } | null> {
  const row = await stationRow(db, seasonId, stationId);
  if (!row || row.plant_id == null) return null;
  const tpl =
    row.template_id != null
      ? await templateById(db, Number(row.template_id))
      : await templateForPlant(db, seasonId, Number(row.plant_id));
  return tpl ? { tpl } : null;
}

export async function submitPlay(userId: number, body: PlayRequest, lang: Lang): Promise<PlayResponseOut> {
  const s = await settings();
  const db = getPool();
  const received = now();

  // the same client_play_id again (offline queue retry, lost reply): the first result, nothing counted twice
  const dup = await findByClientId(db, userId, body.client_play_id);
  if (dup != null) return playResponse(db, userId, dup, lang, s);

  const started = new Date(body.client_started_at);
  if (!Number.isFinite(started.getTime()) || started.getTime() > received.getTime() + CLOCK_SKEW_MS) {
    throw bad('VALIDATION', 'client_started_at is in the future', { field: 'client_started_at' });
  }
  // judge the token when the game started (offline results, 03 §4), never later than now
  const at = new Date(Math.min(started.getTime(), received.getTime()));

  const ci = await one<{ run_id: number; user_id: number }>(
    db,
    'SELECT run_id, user_id FROM checkins WHERE token = ?',
    [body.checkin_token],
  );
  if (!ci || Number(ci.user_id) !== userId) throw checkinError('NOT_FOUND');

  const playId = await tx(async (conn) => {
    // one result at a time per run: attempt numbers, "GP above the best" and run bonuses cannot race
    await exec(conn, 'SELECT id FROM runs WHERE id = ? FOR UPDATE', [ci.run_id]);
    const again = await findByClientId(conn, userId, body.client_play_id);
    if (again != null) return again;
    return recordPlay(conn, { userId, body, at, received, s });
  });
  return playResponse(db, userId, playId, lang, s);
}

async function recordPlay(
  conn: PoolConnection,
  p: { userId: number; body: PlayRequest; at: Date; received: Date; s: Settings },
): Promise<number> {
  const { userId, body, at, received, s } = p;
  const chk = await checkCheckin(body.checkin_token, { userId, at, runAt: received, db: conn });
  if (!chk.ok) throw checkinError(chk.reason);
  const ci = chk.checkin;
  if (at.getTime() < new Date(ci.created_at).getTime() - CLOCK_SKEW_MS) {
    // the game started before this check-in existed
    throw bad('CHECKIN_INVALID', 'The game started before the check-in', { field: 'client_started_at' });
  }
  const stationId = ci.station_id;
  const seasonId = ci.season_id;
  const mode: Mode = ci.play_mode;

  const st = await stationTemplate(conn, seasonId, stationId);
  if (!st) throw notFound('STATION_NOT_FOUND', 'Station has no card this season');
  const version = await pinnedVersion(conn, targetOfStation(stationId), ci.config_version_id, new Date(ci.created_at));
  const versioned = withGameConfig(s, version.config);
  const main = version.config.game;
  const game = body.game_type;
  const fallback = stationFallback(stationId, version.config);
  const gameOk = body.is_fallback ? game !== main && game === fallback : game === main;
  if (!gameOk) {
    throw bad('GAME_MISMATCH', 'This game does not belong to the station', {
      station_id: stationId,
      game: main,
      fallbacks: [fallback],
    });
  }

  const playDate = today(s, at);
  const played = await one<{ n: number }>(
    conn,
    'SELECT COUNT(*) AS n FROM plays WHERE user_id = ? AND station_id = ? AND play_date = ?',
    [userId, stationId, playDate],
  );
  const playsToday = Number(played?.n ?? 0);
  if (playsToday >= s.replays_per_day) {
    throw conflict('REPLAY_LIMIT', 'No plays left today at this station', {
      station_id: stationId,
      plays_today: playsToday,
    });
  }

  // step → ATK → tier → GP value, exactly as Game Lab shows it (shared/src/rules)
  const kind = st.tpl.kind;
  const outcome = scorePlay(game as GameId, body.raw, mode, kind, versioned);
  const params = versioned.difficulty?.[game]?.[mode] ?? {};
  const flags = plausibilityFlags({
    gameId: game as GameId,
    step: outcome.step,
    durationMs: body.duration_ms,
    limitSeconds: limitSeconds(params),
    maxTapsPerSecond: num(body.events_digest?.maxTapsPerSecond) ?? num(body.raw.events?.maxTapsPerSecond) ?? undefined,
    rawScore: body.raw.rawScore,
    theoreticalMax: theoreticalMax(versioned.step_rules[game], params),
  });

  // replays pay only the difference over what this station already paid in this run (04 §4)
  const before = await one<{ paid: number | null }>(
    conn,
    'SELECT SUM(gp_awarded) AS paid FROM plays WHERE run_id = ? AND station_id = ?',
    [ci.run_id, stationId],
  );
  const gp = replayDelta(outcome.gpValue, Number(before?.paid ?? 0));

  const digest = { ...(body.events_digest ?? {}), client_play_id: body.client_play_id };
  const ins = await exec(
    conn,
    `INSERT INTO plays (user_id, run_id, station_id, checkin_id, game_type, is_fallback, play_mode, play_date, attempt_no,
                        raw_score, step, atk, tier, gp_awarded, duration_ms, events_digest, client_started_at,
                        flagged, flag_reason, review_status, config_version_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      ci.run_id,
      stationId,
      ci.id,
      game,
      body.is_fallback ? 1 : 0,
      mode,
      playDate,
      playsToday + 1,
      body.raw.rawScore,
      outcome.step,
      outcome.atk,
      outcome.tier,
      gp,
      body.duration_ms,
      JSON.stringify(digest),
      new Date(body.client_started_at),
      flags.length ? 1 : 0,
      flags.length ? flags.join(',').slice(0, 160) : null,
      flags.length ? 'pending' : 'none',
      version.id,
      received,
    ],
  );
  const playId = ins.insertId;

  // a flagged result still gives the card and the GP (03 §4); it only stays off the leaderboard until reviewed
  await upsertPlayCard(conn, {
    userId,
    tpl: st.tpl,
    runId: ci.run_id,
    playId,
    step: outcome.step,
    atk: outcome.atk,
    tier: outcome.tier,
    at: received,
    s,
    better: (cur) => shouldUpgrade(cur, { atk: outcome.atk, step: outcome.step }),
  });
  await addGp(conn, { userId, delta: gp, reason: 'play', refType: 'play', refId: playId, seasonId });

  await settleRun(conn, { userId, seasonId, runId: ci.run_id, mode, playId, at: received, s });
  return playId;
}

/** Ledger note tying run bonuses to the play that caused them (bonusesFor reads it back). */
export const playNote = (playId: number) => `play:${playId}`;

/**
 * After a play (station or explorer) inside its transaction: run score (04 §6), completion (every station of the
 * run passed — every play passes, step 0 too) and the run/set bonuses that became due.
 */
export async function settleRun(
  conn: PoolConnection,
  p: { userId: number; seasonId: number; runId: number; mode: Mode; playId: number; at: Date; s: Settings },
): Promise<void> {
  const score = await computeRunScore(conn, p.runId, p.mode, p.s);
  const done = (await stationsDone(conn, [p.runId])).get(p.runId) ?? 0;
  const complete = done >= (await stationsTotal(conn));
  await exec(
    conn,
    `UPDATE runs SET run_score = ?,
            completed_at = CASE WHEN ? AND completed_at IS NULL THEN ? ELSE completed_at END,
            status = CASE WHEN ? AND status = 'active' THEN 'completed' ELSE status END
      WHERE id = ?`,
    [score, complete ? 1 : 0, p.at, complete ? 1 : 0, p.runId],
  );
  await awardBonuses(conn, {
    userId: p.userId,
    seasonId: p.seasonId,
    run: { id: p.runId },
    at: p.at,
    s: p.s,
    note: playNote(p.playId),
  });
}

interface PlayRow {
  id: number;
  run_id: number;
  station_id: number;
  step: number;
  atk: number | null;
  tier: PlayResponse['tier'];
  gp_awarded: number;
  attempt_no: number;
  flagged: number;
  flag_reason: string | null;
  season_id: number;
}

/**
 * PlayResponse rebuilt from stored rows, so a repeated client_play_id gets the same answer.
 * "Before this play" values come from the plays with a smaller id.
 */
export async function playResponse(
  db: Db,
  userId: number,
  playId: number,
  lang: Lang,
  s: Settings,
): Promise<PlayResponseOut> {
  const p = await one<PlayRow>(
    db,
    `SELECT p.id, p.run_id, p.station_id, p.step, p.atk, p.tier, p.gp_awarded, p.attempt_no, p.flagged, p.flag_reason, r.season_id
       FROM plays p JOIN runs r ON r.id = p.run_id WHERE p.id = ? AND p.user_id = ?`,
    [playId, userId],
  );
  if (!p) throw notFound('PLAY_NOT_FOUND');
  const runId = Number(p.run_id);
  const stationId = Number(p.station_id);
  const seasonId = Number(p.season_id);

  const prev = await one<{ best: number | null }>(
    db,
    "SELECT MAX(step) AS best FROM plays WHERE run_id = ? AND station_id = ? AND id < ? AND review_status <> 'voided'",
    [runId, stationId, playId],
  );
  // the card before this play = the best earlier play at this station in the season (same rule as the upgrade)
  const prior = await one<{ n: number; atk: number | null; step: number | null }>(
    db,
    `SELECT COUNT(*) AS n, MAX(p2.atk) AS atk, MAX(p2.step) AS step
       FROM plays p2 JOIN runs r2 ON r2.id = p2.run_id
      WHERE p2.user_id = ? AND r2.season_id = ? AND p2.station_id = ? AND p2.id < ?`,
    [userId, seasonId, stationId, playId],
  );
  const priorCard =
    Number(prior?.n ?? 0) > 0
      ? { atk: prior!.atk == null ? null : Number(prior!.atk), step: prior!.step == null ? null : Number(prior!.step) }
      : null;
  const upgraded = shouldUpgrade(priorCard, { atk: p.atk == null ? null : Number(p.atk), step: Number(p.step) });

  const total = await stationsTotal(db);
  const doneThrough = await one<{ upto: number; done_before: number }>(
    db,
    `SELECT COUNT(DISTINCT station_id) AS upto,
            COUNT(DISTINCT CASE WHEN id < ? THEN station_id END) AS done_before
       FROM plays WHERE run_id = ? AND station_id IS NOT NULL AND review_status <> 'voided' AND id <= ?`,
    [playId, runId, playId],
  );
  const runCompleted = Number(doneThrough?.upto ?? 0) >= total;
  const justCompleted = runCompleted && Number(doneThrough?.done_before ?? 0) < total;

  const st = await stationTemplate(db, seasonId, stationId);
  if (!st) throw notFound('STATION_NOT_FOUND');
  const [plant, season, owned] = await Promise.all([
    plantById(db, Number(st.tpl.plant_id)),
    seasonById(db, seasonId),
    ownedCard(db, userId, Number(st.tpl.id)),
  ]);
  if (!plant || !owned) throw notFound('CARD_NOT_FOUND');
  const quiz = await quizState(db, userId, st.tpl, s);

  return {
    play_id: Number(p.id),
    station_id: stationId,
    step: Number(p.step),
    atk: p.atk == null ? null : Number(p.atk),
    tier: p.tier,
    card: buildCard({ template: st.tpl, plant, season, owned, lang }, s),
    upgraded,
    previous_step: prev?.best == null ? null : Number(prev.best),
    gp_awarded: Number(p.gp_awarded),
    gp_balance: await balance(db, userId),
    plays_left: playsLeft(Number(p.attempt_no), s.replays_per_day),
    run_completed: runCompleted,
    bonuses: await bonusesFor(db, userId, playNote(playId)),
    quiz_available: quiz.available,
    flagged: !!Number(p.flagged),
    run_just_completed: justCompleted,
    card_id: Number(owned.id),
    flag_reason: p.flag_reason,
  };
}
