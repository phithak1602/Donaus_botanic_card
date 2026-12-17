// Explorer spots (E1–E3, 04 §3) and explorer plays (POST /explore/:spotId/plays): like POST /plays but without a
// check-in token — a usable run is required and the reported position is checked loosely against the spot.
// Scoring with the shared rules (explorer_lens → step → ATK of the mode row → tier; GP = exploreGp, capped per card),
// the card is only ever upgraded, GP above the best of the run at that spot only, all in one transaction.
import type { PoolConnection } from 'mysql2/promise';
import type { ExplorePlayRequest, ExplorePlayResponse, ExploreSpot, Lang, Mode, PlayResponse, Settings, Tier } from '@bcq/shared';
import {
  capped,
  playsLeft,
  plausibilityFlags,
  replayDelta,
  scorePlay,
  shouldUpgrade,
  withGameConfig,
} from '@bcq/shared';
import { exec, getPool, json, one, q, tx, type Db } from '../../db';
import { bad, conflict, notFound } from '../../lib/errors';
import { distanceM } from '../../lib/geo';
import { addGp, balance } from '../../lib/ledger';
import { now, today } from '../../lib/time';
import { settings } from '../../settings';
import { bonusesFor, quizState, upsertPlayCard } from '../cards/service';
import { liveConfig, type ConfigVersion } from '../game-config/service';
import { CLOCK_SKEW_MS, findByClientId, limitSeconds, playNote, settleRun, theoreticalMax } from '../plays/service';
import { requireUsableRun, stationsTotal, usableRun } from '../runs/service';
import { buildCard, contentSeason, i18n, ownedCard, plantById, seasonById, templateById } from '../stations/content';

export const EXPLORER_GAME = 'explorer_lens' as const;

/**
 * Loose GPS check (07: "ตรวจระยะ GPS แบบหลวม"): a play counts when
 *   distance(device, spot) ≤ radius_m + min(accuracy, GPS_ACCURACY_CAP_M) + GPS_TOLERANCE_M.
 * Technical anti-cheat margins (GPS under trees/roofs), not business numbers.
 */
export const GPS_TOLERANCE_M = 30;
export const GPS_ACCURACY_CAP_M = 100;
export const VERSION_LOOKBACK_MS = 2 * 3600_000;

export interface SpotRow {
  id: number;
  code: string;
  plant_id: number;
  lat: number | null;
  lng: number | null;
  radius_m: number;
  active: number;
  template_id: number;
  art_url: string | null;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  scientific: string;
}

/** Spots with an explorer card template in the season (explore_spots has no season: the template links them). */
const SPOT_SQL = `
  SELECT e.id, e.code, e.plant_id, e.lat, e.lng, e.radius_m, e.active, t.id AS template_id, t.art_url,
         p.name_th, p.name_en, p.name_zh, p.scientific
    FROM explore_spots e
    JOIN card_templates t ON t.plant_id = e.plant_id AND t.season_id = ? AND t.kind = 'explorer'
    JOIN plants p ON p.id = e.plant_id`;

export const spotRows = (db: Db, seasonId: number) => q<SpotRow>(db, `${SPOT_SQL} WHERE e.active = 1 ORDER BY e.code, e.id`, [seasonId]);
export const spotRow = (db: Db, seasonId: number, spotId: number) => one<SpotRow>(db, `${SPOT_SQL} WHERE e.id = ?`, [seasonId, spotId]);

/** Radius used for the alert and the check: the spot's own radius, never smaller than settings.explore_radius_m. */
export const spotRadius = (spot: Pick<SpotRow, 'radius_m'>, s: Pick<Settings, 'explore_radius_m'>) =>
  Math.max(Number(spot.radius_m) || 0, Number(s.explore_radius_m) || 0);

const numOrNull = (v: unknown) => (v == null ? null : Number(v));

/** GET /explore/spots: the spots of the run's season (else the season on the map) with the player's progress. */
export async function listSpots(db: Db, userId: number, at: Date, s: Settings): Promise<ExploreSpot[]> {
  const run = await usableRun(db, userId, at);
  const seasonId = run ? Number(run.season_id) : await contentSeason(db, at);
  const spots = await spotRows(db, seasonId);
  if (!spots.length) return [];
  const cards = await q<{ id: number; template_id: number; best_step: number | null; atk: number | null; tier: Tier | null }>(
    db,
    'SELECT id, template_id, best_step, atk, tier FROM user_cards WHERE user_id = ? AND template_id IN (?)',
    [userId, spots.map((r) => r.template_id)],
  );
  const cardBy = new Map(cards.map((c) => [Number(c.template_id), c]));
  const played = await q<{ spot_id: number; n: number }>(
    db,
    'SELECT spot_id, COUNT(*) AS n FROM plays WHERE user_id = ? AND spot_id IS NOT NULL AND play_date = ? GROUP BY spot_id',
    [userId, today(s, at)],
  );
  const playedBy = new Map(played.map((r) => [Number(r.spot_id), Number(r.n)]));
  const mode = (run?.play_mode ?? null) as Mode | null;
  const versioned = withGameConfig(s, (await liveConfig(db, 'explorer', at)).config);
  const params = (mode ? versioned.difficulty?.[EXPLORER_GAME]?.[mode] : undefined) ?? {};
  return spots.map((r) => {
    const c = cardBy.get(Number(r.template_id));
    const n = playedBy.get(Number(r.id)) ?? 0;
    return {
      id: Number(r.id),
      code: r.code,
      name: i18n(r.name_th, r.name_en, r.name_zh),
      plant: { id: Number(r.plant_id), scientific: r.scientific, art: r.art_url },
      template_id: Number(r.template_id),
      lat: numOrNull(r.lat),
      lng: numOrNull(r.lng),
      radius_m: spotRadius(r, s),
      found: !!c,
      card_id: c ? Number(c.id) : null,
      best_step: c ? numOrNull(c.best_step) : null,
      atk: c ? numOrNull(c.atk) : null,
      tier: c?.tier ?? null,
      plays_today: n,
      plays_left: run ? playsLeft(n, s.replays_per_day) : 0,
      mode,
      params,
    };
  });
}

/**
 * The loose position check. The spot without coordinates (staff have not entered them yet) cannot be checked: allowed.
 * A spot with coordinates needs a position in the body (GPS_REQUIRED) inside the allowed distance (TOO_FAR).
 */
export function checkDistance(
  spot: Pick<SpotRow, 'lat' | 'lng' | 'radius_m'>,
  body: Pick<ExplorePlayRequest, 'lat' | 'lng' | 'accuracy'>,
  s: Pick<Settings, 'explore_radius_m'>,
): number | null {
  if (spot.lat == null || spot.lng == null) return null;
  if (body.lat == null || body.lng == null) throw bad('GPS_REQUIRED', 'The device position is needed at an explorer spot');
  const d = distanceM({ lat: Number(spot.lat), lng: Number(spot.lng) }, { lat: body.lat, lng: body.lng });
  const acc = Math.min(Math.max(0, body.accuracy ?? 0), GPS_ACCURACY_CAP_M);
  const allowed = spotRadius(spot, s) + acc + GPS_TOLERANCE_M;
  if (d > allowed) throw conflict('TOO_FAR', 'Too far from the explorer spot', { distance_m: Math.round(d), allowed_m: Math.round(allowed) });
  return d;
}

export async function submitExplorePlay(userId: number, spotId: number, body: ExplorePlayRequest, lang: Lang): Promise<ExplorePlayResponse> {
  const s = await settings();
  const db = getPool();
  const received = now();

  // the same client_play_id again (offline queue retry, lost reply): the first result, nothing counted twice
  const dup = await findByClientId(db, userId, body.client_play_id);
  if (dup != null) return explorePlayResponse(db, userId, dup, lang, s, spotId);

  if (body.game_type !== EXPLORER_GAME) {
    throw bad('GAME_MISMATCH', 'Explorer spots use the explorer lens', { game: EXPLORER_GAME, fallbacks: [] });
  }
  const started = new Date(body.client_started_at);
  if (!Number.isFinite(started.getTime()) || started.getTime() > received.getTime() + CLOCK_SKEW_MS) {
    throw bad('VALIDATION', 'client_started_at is in the future', { field: 'client_started_at' });
  }
  const at = new Date(Math.min(started.getTime(), received.getTime()));
  const versionAt = new Date(Math.max(at.getTime(), received.getTime() - VERSION_LOOKBACK_MS));
  const version = await liveConfig(db, 'explorer', versionAt);

  // the run is judged when the result arrives (as POST /plays does): NO_RUN / RUN_EXPIRED
  const run = await requireUsableRun(db, userId, received);
  const spot = await spotRow(db, Number(run.season_id), spotId);
  if (!spot || !Number(spot.active)) throw notFound('SPOT_NOT_FOUND', 'No explorer spot with this id this season');
  const distance = checkDistance(spot, body, s);

  const playId = await tx(async (conn) => {
    // one result at a time per run: attempt numbers, "GP above the best" and bonuses cannot race
    const locked = await one<{ started_at: Date }>(conn, 'SELECT started_at FROM runs WHERE id = ? FOR UPDATE', [run.id]);
    const again = await findByClientId(conn, userId, body.client_play_id);
    if (again != null) return again;
    if (locked && at.getTime() < new Date(locked.started_at).getTime() - CLOCK_SKEW_MS) {
      throw bad('VALIDATION', 'The game started before the run', { field: 'client_started_at' });
    }
    return recordExplorePlay(conn, {
      userId,
      runId: Number(run.id),
      seasonId: Number(run.season_id),
      mode: run.play_mode,
      spot,
      body,
      at,
      received,
      distance,
      s,
      version,
    });
  });
  return explorePlayResponse(db, userId, playId, lang, s, spotId);
}

async function recordExplorePlay(
  conn: PoolConnection,
  p: {
    userId: number;
    runId: number;
    seasonId: number;
    mode: Mode;
    spot: SpotRow;
    body: ExplorePlayRequest;
    at: Date;
    received: Date;
    distance: number | null;
    s: Settings;
    version: ConfigVersion;
  },
): Promise<number> {
  const { userId, runId, seasonId, mode, spot, body, at, received, s, version } = p;
  const versioned = withGameConfig(s, version.config);
  const tpl = await templateById(conn, Number(spot.template_id));
  if (!tpl) throw notFound('SPOT_NOT_FOUND');
  const spotId = Number(spot.id);

  // replays: the same daily limit as a station (settings.replays_per_day, per spot per Bangkok day)
  const playDate = today(s, at);
  const played = await one<{ n: number }>(conn, 'SELECT COUNT(*) AS n FROM plays WHERE user_id = ? AND spot_id = ? AND play_date = ?', [
    userId,
    spotId,
    playDate,
  ]);
  const playsToday = Number(played?.n ?? 0);
  if (playsToday >= s.replays_per_day) {
    throw conflict('REPLAY_LIMIT', 'No plays left today at this spot', { spot_id: spotId, plays_today: playsToday });
  }

  const outcome = scorePlay(EXPLORER_GAME, body.raw, mode, 'explorer', versioned);
  const params = versioned.difficulty?.[EXPLORER_GAME]?.[mode] ?? {};
  const flags = plausibilityFlags({
    gameId: EXPLORER_GAME,
    step: outcome.step,
    durationMs: body.duration_ms,
    limitSeconds: limitSeconds(params),
    maxTapsPerSecond: (body.events_digest?.maxTapsPerSecond ?? body.raw.events?.maxTapsPerSecond) || undefined,
    rawScore: body.raw.rawScore,
    theoreticalMax: theoreticalMax(versioned.step_rules[EXPLORER_GAME], params),
  });

  // GP = ATK ÷ explore_divisor capped per card (exploreGp); a replay pays only the part above what this spot already
  // paid in the run (04 §4); optional run-wide cap gp_sources.explore_total_cap (04 §5 "เพดาน 300"; absent = 3 × per card)
  const before = await one<{ paid: number | null; all: number | null }>(
    conn,
    `SELECT SUM(CASE WHEN spot_id = ? THEN gp_awarded ELSE 0 END) AS paid, SUM(gp_awarded) AS \`all\`
       FROM plays WHERE run_id = ? AND spot_id IS NOT NULL`,
    [spotId, runId],
  );
  const delta = replayDelta(outcome.gpValue, Number(before?.paid ?? 0));
  const gp = capped(delta, Number(before?.all ?? 0), s.gp_sources.explore_total_cap);

  const digest: Record<string, unknown> = { ...(body.events_digest ?? {}), client_play_id: body.client_play_id };
  if (p.distance != null) digest.distance_m = Math.round(p.distance);
  if (body.accuracy != null) digest.gps_accuracy_m = Math.round(body.accuracy);
  const ins = await exec(
    conn,
    `INSERT INTO plays (user_id, run_id, station_id, spot_id, checkin_id, game_type, is_fallback, play_mode, play_date, attempt_no,
                        raw_score, step, atk, tier, gp_awarded, duration_ms, events_digest, client_started_at,
                        flagged, flag_reason, review_status, config_version_id, created_at)
     VALUES (?, ?, NULL, ?, NULL, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      runId,
      spotId,
      EXPLORER_GAME,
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
    tpl,
    runId,
    playId,
    step: outcome.step,
    atk: outcome.atk,
    tier: outcome.tier,
    at: received,
    s,
    better: (cur) => shouldUpgrade(cur, { atk: outcome.atk, step: outcome.step }),
  });
  await addGp(conn, { userId, delta: gp, reason: 'explore', refType: 'play', refId: playId, seasonId });
  await settleRun(conn, { userId, seasonId, runId, mode, playId, at: received, s });
  return playId;
}

interface ExplorePlayRow {
  id: number;
  run_id: number;
  spot_id: number | null;
  step: number;
  atk: number | null;
  tier: PlayResponse['tier'];
  gp_awarded: number;
  attempt_no: number;
  flagged: number;
  flag_reason: string | null;
  events_digest: unknown;
  season_id: number;
}

/** ExplorePlayResponse rebuilt from stored rows, so a repeated client_play_id gets the same answer. */
export async function explorePlayResponse(
  db: Db,
  userId: number,
  playId: number,
  lang: Lang,
  s: Settings,
  expectSpotId?: number,
): Promise<ExplorePlayResponse> {
  const p = await one<ExplorePlayRow>(
    db,
    `SELECT p.id, p.run_id, p.spot_id, p.step, p.atk, p.tier, p.gp_awarded, p.attempt_no, p.flagged, p.flag_reason, p.events_digest,
            r.season_id
       FROM plays p JOIN runs r ON r.id = p.run_id WHERE p.id = ? AND p.user_id = ?`,
    [playId, userId],
  );
  if (!p) throw notFound('PLAY_NOT_FOUND');
  if (p.spot_id == null || (expectSpotId != null && Number(p.spot_id) !== expectSpotId)) {
    // the id was already used for another play (station or another spot)
    throw conflict('CLIENT_PLAY_ID_REUSED', 'client_play_id belongs to another play');
  }
  const runId = Number(p.run_id);
  const spotId = Number(p.spot_id);
  const seasonId = Number(p.season_id);
  const spot = await spotRow(db, seasonId, spotId);
  if (!spot) throw notFound('SPOT_NOT_FOUND');

  const prev = await one<{ best: number | null }>(
    db,
    "SELECT MAX(step) AS best FROM plays WHERE run_id = ? AND spot_id = ? AND id < ? AND review_status <> 'voided'",
    [runId, spotId, playId],
  );
  // the card before this play = the best earlier play at this spot in the season (same rule as the upgrade)
  const prior = await one<{ n: number; atk: number | null; step: number | null }>(
    db,
    `SELECT COUNT(*) AS n, MAX(p2.atk) AS atk, MAX(p2.step) AS step
       FROM plays p2 JOIN runs r2 ON r2.id = p2.run_id
      WHERE p2.user_id = ? AND r2.season_id = ? AND p2.spot_id = ? AND p2.id < ?`,
    [userId, seasonId, spotId, playId],
  );
  const priorCard = Number(prior?.n ?? 0) > 0 ? { atk: numOrNull(prior!.atk), step: numOrNull(prior!.step) } : null;
  const upgraded = shouldUpgrade(priorCard, { atk: numOrNull(p.atk), step: Number(p.step) });

  const total = await stationsTotal(db);
  const doneThrough = await one<{ upto: number }>(
    db,
    "SELECT COUNT(DISTINCT station_id) AS upto FROM plays WHERE run_id = ? AND station_id IS NOT NULL AND review_status <> 'voided' AND id <= ?",
    [runId, playId],
  );

  const tpl = await templateById(db, Number(spot.template_id));
  if (!tpl) throw notFound('SPOT_NOT_FOUND');
  const [plant, season, owned] = await Promise.all([plantById(db, Number(tpl.plant_id)), seasonById(db, seasonId), ownedCard(db, userId, Number(tpl.id))]);
  if (!plant || !owned) throw notFound('CARD_NOT_FOUND');
  const quiz = await quizState(db, userId, tpl, s);
  const digest = json<Record<string, unknown> | null>(p.events_digest, null);
  const dist = digest && typeof digest.distance_m === 'number' ? digest.distance_m : null;

  return {
    play_id: Number(p.id),
    station_id: null,
    spot_id: spotId,
    spot_code: spot.code,
    distance_m: dist,
    step: Number(p.step),
    atk: numOrNull(p.atk),
    tier: p.tier,
    card: buildCard({ template: tpl, plant, season, owned, lang }, s),
    upgraded,
    previous_step: numOrNull(prev?.best),
    gp_awarded: Number(p.gp_awarded),
    gp_balance: await balance(db, userId),
    plays_left: playsLeft(Number(p.attempt_no), s.replays_per_day),
    run_completed: Number(doneThrough?.upto ?? 0) >= total,
    bonuses: await bonusesFor(db, userId, playNote(playId)),
    quiz_available: quiz.available,
    flagged: !!Number(p.flagged),
    // an explorer play never passes a station, so it never completes the run itself
    run_just_completed: false,
    card_id: Number(owned.id),
    flag_reason: p.flag_reason,
  };
}
