// GET /me/runs/:id/summary — RunComplete (also works while the run is still going): stations, explorer spots,
// run score, bonuses, GP earned in the run, balance → baht, and a live preview of today's solo rank.
import type { Mode, RunBonusKind, RunSummary, Settings, Tier } from '@bcq/shared';
import { compareRows, gpToBaht, rankBoard, runScoreCap, tierForStep, type BoardRow } from '@bcq/shared';
import { config } from '../../config';
import { one, q, type Db } from '../../db';
import { notFound } from '../../lib/errors';
import { balance } from '../../lib/ledger';
import { i18n } from '../stations/content';
import { stationRows } from '../stations/service';
import { spotRows } from '../explore/service';
import { toRunView, type RunRow } from './service';

const RUN_COLS =
  "id, user_id, order_id, group_id, season_id, play_mode, DATE_FORMAT(play_date, '%Y-%m-%d') AS play_date, valid_until, run_score, status, started_at, completed_at";

type SummaryRun = RunRow & { started_at: Date; completed_at: Date | null };

/** Absolute share URLs (the API lives under /api of PUBLIC_BASE_URL). */
export function shareLinks(kind: 'card' | 'run', id: number) {
  const base = `${config().PUBLIC_BASE_URL.replace(/\/+$/, '')}/api/share/${kind}/${id}`;
  return { image: `${base}.png`, page: base };
}

const num = (v: unknown) => (v == null ? null : Number(v));
const inList = (ids: number[]) => (ids.length ? ids : [0]);

export interface BestRow {
  key: number;
  best_step: number | null;
  atk: number | null;
  plays: number;
  gp: number;
}

/** Best step / ATK, play count and GP per station (or spot) of a run; voided plays never count as a result. */
export async function bestBy(db: Db, runId: number, col: 'station_id' | 'spot_id'): Promise<Map<number, BestRow>> {
  const rows = await q<BestRow>(
    db,
    `SELECT ${col} AS \`key\`,
            MAX(CASE WHEN review_status <> 'voided' THEN step END) AS best_step,
            MAX(CASE WHEN review_status <> 'voided' THEN atk END) AS atk,
            COUNT(*) AS plays, COALESCE(SUM(gp_awarded), 0) AS gp
       FROM plays WHERE run_id = ? AND ${col} IS NOT NULL GROUP BY ${col}`,
    [runId],
  );
  return new Map(rows.map((r) => [Number(r.key), r]));
}

/** Tier shown for a best result: heritage when the station gives no ATK (station 6), else from the step. */
export const tierOf = (b: BestRow | undefined, s: Settings): Tier | null => {
  if (!b || b.best_step == null) return null;
  if (b.atk == null) return 'heritage';
  return tierForStep(Number(b.best_step), s.step_to_tier);
};

/**
 * GP earned in the run, by reason: rows tied to the run by reference (its check-ins, plays, run bonuses, set bonus
 * caused by one of its plays) plus sign scans / quiz answers / sign-caused set bonus made between start and park close.
 */
async function runGp(
  db: Db,
  userId: number,
  run: SummaryRun,
): Promise<{ byReason: Record<string, number>; setBonus: number }> {
  const runId = Number(run.id);
  const from = new Date(run.started_at);
  const to = new Date(run.valid_until);
  const ids = async (sql: string, params: unknown[]) =>
    (await q<{ id: number }>(db, sql, params)).map((r) => Number(r.id));
  const playIds = await ids('SELECT id FROM plays WHERE run_id = ?', [runId]);
  const checkinIds = await ids('SELECT id FROM checkins WHERE run_id = ?', [runId]);
  const signPlants = await ids(
    'SELECT plant_id AS id FROM sign_scans WHERE user_id = ? AND season_id = ? AND scanned_at >= ? AND scanned_at <= ?',
    [userId, run.season_id, from, to],
  );
  const quizCards = await ids(
    `SELECT uc.id FROM user_cards uc JOIN quiz_answers qa ON qa.user_id = uc.user_id AND qa.template_id = uc.template_id
      WHERE uc.user_id = ? AND qa.answered_at >= ? AND qa.answered_at <= ?`,
    [userId, from, to],
  );
  const notes = [...playIds.map((id) => `play:${id}`), ...signPlants.map((id) => `sign:${id}`)];
  const rows = await q<{ reason: string; gp: number }>(
    db,
    `SELECT reason, SUM(delta) AS gp FROM gp_ledger
      WHERE user_id = ? AND delta > 0 AND (
            (ref_type = 'checkin' AND ref_id IN (?))
         OR (ref_type = 'play' AND ref_id IN (?))
         OR (ref_type = 'run' AND ref_id = ?)
         OR (reason = 'set_bonus' AND season_id = ? AND note IN (?))
         OR (reason = 'scan' AND ref_type = 'sign' AND season_id = ? AND ref_id IN (?))
         OR (reason = 'quiz' AND ref_type = 'card' AND ref_id IN (?)))
      GROUP BY reason`,
    [
      userId,
      inList(checkinIds),
      inList(playIds),
      runId,
      run.season_id,
      notes.length ? notes : [''],
      run.season_id,
      inList(signPlants),
      inList(quizCards),
    ],
  );
  const byReason: Record<string, number> = {};
  for (const r of rows) byReason[r.reason] = Number(r.gp);
  return { byReason, setBonus: byReason.set_bonus ?? 0 };
}

/**
 * Today's solo rank preview (04 §6): runs of the same mode bought the same Bangkok day (owner 2026-12-15: boards are
 * per mode), each player's best run only, flagged runs
 * (a play waiting for review) and reported nicknames left out, ties → whoever completed first. null when this
 * run itself is hidden. Computed live (the leaderboard module may cache its own board).
 */
async function rankToday(db: Db, run: SummaryRun): Promise<number | null> {
  if (run.status === 'refunded') return null;
  const rows = await q<{
    id: number;
    user_id: number;
    run_score: number;
    play_mode: Mode;
    completed_at: Date | null;
    hidden: number;
    flagged: number;
  }>(
    db,
    `SELECT r.id, r.user_id, r.run_score, r.play_mode, r.completed_at,
            (u.nickname_status = 'reported' OR u.deleted_at IS NOT NULL) AS hidden,
            EXISTS (SELECT 1 FROM plays p WHERE p.run_id = r.id AND p.review_status = 'pending') AS flagged
       FROM runs r JOIN users u ON u.id = r.user_id
      WHERE r.play_date = ? AND r.play_mode = ? AND r.status <> 'refunded'`,
    [run.play_date, run.play_mode],
  );
  const toBoard = (r: (typeof rows)[number]): BoardRow => ({
    entityId: Number(r.id),
    userId: Number(r.user_id),
    displayName: '',
    score: Number(r.run_score),
    mode: r.play_mode,
    completedAt: r.completed_at,
    hidden: !!Number(r.hidden),
    flagged: !!Number(r.flagged),
  });
  const mine = rows.find((r) => Number(r.id) === Number(run.id));
  if (!mine) return null;
  const me = toBoard(mine);
  if (me.hidden || me.flagged) return null;
  const others = rankBoard(rows.filter((r) => Number(r.user_id) !== Number(run.user_id)).map(toBoard), {
    solo: true,
    mode: me.mode,
  });
  return 1 + others.filter((o) => compareRows(o, me) < 0).length;
}

export async function runSummary(db: Db, userId: number, runId: number, s: Settings): Promise<RunSummary> {
  const run = await one<SummaryRun>(db, `SELECT ${RUN_COLS} FROM runs WHERE id = ? AND user_id = ?`, [runId, userId]);
  if (!run) throw notFound('RUN_NOT_FOUND');
  const seasonId = Number(run.season_id);
  const mode = run.play_mode;

  const [view, stations, spots, byStation, bySpot] = await Promise.all([
    toRunView(db, run),
    stationRows(db, seasonId),
    spotRows(db, seasonId),
    bestBy(db, runId, 'station_id'),
    bestBy(db, runId, 'spot_id'),
  ]);

  const stationList = stations.map((st) => {
    const b = byStation.get(Number(st.id));
    const passed = !!b && b.best_step != null;
    return {
      station_id: Number(st.id),
      name: i18n(st.house_name_th, st.house_name_en, st.house_name_zh),
      passed,
      best_step: passed ? Number(b!.best_step) : null,
      atk: passed ? num(b!.atk) : null,
      tier: tierOf(b, s),
      plays: b ? Number(b.plays) : 0,
      gp: b ? Number(b.gp) : 0,
    };
  });
  const explorer = spots.map((sp) => {
    const b = bySpot.get(Number(sp.id));
    const found = !!b && b.best_step != null;
    return {
      spot_id: Number(sp.id),
      code: sp.code,
      name: i18n(sp.name_th, sp.name_en, sp.name_zh),
      found_in_run: found,
      best_step: found ? Number(b!.best_step) : null,
      atk: found ? num(b!.atk) : null,
      tier: tierOf(b, s),
      gp: b ? Number(b.gp) : 0,
    };
  });

  const passed = stationList.filter((x) => x.passed);
  const totalAtk = [...passed, ...explorer.filter((x) => x.found_in_run)].reduce((n, x) => n + (x.atk ?? 0), 0);

  const gp = await runGp(db, userId, run);
  const runBonus = await q<{ reason: RunBonusKind; gp: number }>(
    db,
    "SELECT reason, SUM(delta) AS gp FROM gp_ledger WHERE user_id = ? AND ref_type = 'run' AND ref_id = ? AND reason IN ('complete_bonus','perfect_bonus') GROUP BY reason",
    [userId, runId],
  );
  const paid = new Map<RunBonusKind, number>(runBonus.map((r) => [r.reason, Number(r.gp)]));
  if (gp.setBonus > 0) paid.set('set_bonus', gp.setBonus);
  const bonuses = (['complete_bonus', 'perfect_bonus', 'set_bonus'] as RunBonusKind[]).map((kind) => ({
    kind,
    gp: paid.get(kind) ?? Number(s.gp_sources[kind] ?? 0),
    awarded: paid.has(kind),
  }));

  const cards = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM user_cards WHERE user_id = ? AND run_id = ?', [
    userId,
    runId,
  ]);
  const gpBalance = await balance(db, userId);

  return {
    run: {
      ...view,
      completed_at: run.completed_at ? new Date(run.completed_at).toISOString() : null,
      season_id: seasonId,
    },
    stations: stationList,
    explorer,
    stations_passed: passed.length,
    stations_total: view.stations_total,
    perfect_stations: passed.filter((x) => (x.best_step ?? 0) >= 10).length,
    step_sum: passed.reduce((n, x) => n + (x.best_step ?? 0), 0),
    total_atk: totalAtk,
    run_score: Number(run.run_score),
    run_score_cap: runScoreCap(mode, s.atk_table),
    mode,
    bonuses,
    gp: { total: Object.values(gp.byReason).reduce((n, v) => n + v, 0), by_reason: gp.byReason },
    gp_balance: gpBalance,
    discount_baht: gpToBaht(gpBalance, s.gp_rate),
    rank_today: await rankToday(db, run),
    cards_in_run: Number(cards?.n ?? 0),
    share: shareLinks('run', runId),
  };
}
