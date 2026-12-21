// Leaderboard boards (04 §6) computed from runs at query time and cached in memory per (kind, period, mode, season, day).
// Every board is one mode (owner 2026-12-15): solo = runs of that mode, team / school = groups whose play_mode is that mode.
// Same rules as the RunComplete rank preview (runs/summary.ts rankToday): best run per player, ties → whoever
// finished first, flagged runs (a play waiting for review) / reported names / deleted accounts / refunded runs left out.
import type {
  BoardKind,
  BoardPeriod,
  I18nText,
  LeaderboardMine,
  LeaderboardResponse,
  LeaderboardRow,
  Mode,
  Settings,
} from '@bcq/shared';
import { BOARD_TOP, compareRows, groupAverage, rankBoard, type BoardRow } from '@bcq/shared';
import { one, q, type Db } from '../../db';
import { notFound } from '../../lib/errors';
import { now, today } from '../../lib/time';
import { seasonFor } from '../runs/service';

/** how long a computed board is served from memory */
export const BOARD_CACHE_MS = 30_000;

/** One candidate row of a board, before the hidden / flagged filter. */
export interface Entry {
  userId: number | null;
  groupId: number | null;
  name: string;
  score: number;
  mode: Mode;
  completedAt: Date | null;
  /** Bangkok play date YYYY-MM-DD (earliest run of a group) */
  date: string;
  /** name reported, waiting for staff */
  hidden: boolean;
  /** a play of the run (or of a counted group member's run) waits for review */
  flagged: boolean;
  /** group rows: every member (playing or not) — "my group" */
  memberIds: number[];
}

export interface RankedEntry extends Entry {
  rank: number;
  showDate: boolean;
}

interface Board {
  /** visible rows, ranked */
  ranked: RankedEntry[];
  /** every candidate (incl. hidden / flagged), for "my row" */
  all: Entry[];
  builtAt: Date;
}

const toBoardRow = (e: Entry, i: number): BoardRow & { e: Entry } => ({
  entityId: i,
  userId: e.userId ?? e.groupId,
  displayName: e.name,
  score: e.score,
  mode: e.mode,
  completedAt: e.completedAt,
  hidden: e.hidden,
  flagged: e.flagged,
  e,
});

/**
 * Visible rows ranked: hidden/flagged out, best row per player on solo boards (shared rankBoard), score 0 out,
 * competition ranks (same score and same finish time → same rank, which equals summary.ts "1 + rows ahead").
 */
export function rankEntries(all: Entry[], kind: BoardKind, mode: Mode): RankedEntry[] {
  const best = rankBoard(all.map(toBoardRow), { solo: kind === 'solo', mode }).filter((r) => r.score > 0);
  const out: RankedEntry[] = [];
  best.forEach((r, i) => {
    const prev = out[i - 1];
    // "not strictly ahead" (compareRows gives NaN for two unfinished rows) = same rank, like summary.ts
    const rank = prev && !(compareRows(best[i - 1], r) < 0) ? prev.rank : i + 1;
    out.push({ ...(r as unknown as { e: Entry }).e, rank, showDate: false });
  });
  if (kind === 'school') {
    const count = new Map<string, number>();
    for (const r of out) count.set(r.name, (count.get(r.name) ?? 0) + 1);
    for (const r of out) r.showDate = (count.get(r.name) ?? 0) > 1;
  }
  return out;
}

/** WHERE part on a runs alias for the period. */
function periodWhere(
  alias: string,
  period: BoardPeriod,
  day: string,
  seasonId: number | null,
): { sql: string; params: unknown[] } {
  if (period === 'today') return { sql: `${alias}.play_date = ?`, params: [day] };
  if (period === 'season') return { sql: `${alias}.season_id = ?`, params: [seasonId] };
  return { sql: '1 = 1', params: [] };
}

async function soloEntries(
  db: Db,
  period: BoardPeriod,
  mode: Mode,
  day: string,
  seasonId: number | null,
): Promise<Entry[]> {
  const w = periodWhere('r', period, day, seasonId);
  const rows = await q<{
    user_id: number;
    nickname: string;
    run_score: number;
    play_mode: Mode;
    completed_at: Date | null;
    play_date: string;
    hidden: number;
    flagged: number;
  }>(
    db,
    `SELECT r.user_id, u.nickname, r.run_score, r.play_mode, r.completed_at, DATE_FORMAT(r.play_date, '%Y-%m-%d') AS play_date,
            (u.nickname_status = 'reported') AS hidden,
            EXISTS (SELECT 1 FROM plays p WHERE p.run_id = r.id AND p.review_status = 'pending') AS flagged
       FROM runs r JOIN users u ON u.id = r.user_id
      WHERE r.status <> 'refunded' AND u.deleted_at IS NULL AND r.play_mode = ? AND ${w.sql}`,
    [mode, ...w.params],
  );
  return rows.map((r) => ({
    userId: Number(r.user_id),
    groupId: null,
    name: r.nickname,
    score: Number(r.run_score),
    mode: r.play_mode,
    completedAt: r.completed_at,
    date: r.play_date,
    hidden: !!Number(r.hidden),
    flagged: !!Number(r.flagged),
    memberIds: [],
  }));
}

/**
 * Team / school rows: score = average run score of the registered members who play (host/teacher with plays = 0
 * left out; members who did not finish count with what they have). Members whose account was deleted or whose run
 * was refunded leave the average. The row is held back while a counted member's run is flagged. Finish time for
 * ties = when the last counted member completed (null while someone has not).
 */
async function groupEntries(
  db: Db,
  kind: 'team' | 'school',
  period: BoardPeriod,
  mode: Mode,
  day: string,
  seasonId: number | null,
): Promise<Entry[]> {
  const w = periodWhere('r2', period, day, seasonId);
  const rows = await q<{
    group_id: number;
    group_name: string;
    play_mode: Mode;
    name_status: string;
    user_id: number;
    plays: number;
    deleted: number;
    run_status: string | null;
    run_score: number | null;
    completed_at: Date | null;
    play_date: string | null;
    flagged: number;
  }>(
    db,
    `SELECT g.id AS group_id, g.group_name, g.play_mode, g.name_status, gm.user_id, gm.plays,
            (u.deleted_at IS NOT NULL) AS deleted, r.status AS run_status, r.run_score, r.completed_at,
            DATE_FORMAT(r.play_date, '%Y-%m-%d') AS play_date,
            (r.id IS NOT NULL AND EXISTS (SELECT 1 FROM plays p WHERE p.run_id = r.id AND p.review_status = 'pending')) AS flagged
       FROM player_groups g
       JOIN group_members gm ON gm.group_id = g.id
       JOIN users u ON u.id = gm.user_id
       LEFT JOIN runs r ON r.id = gm.run_id
      WHERE g.kind = ? AND g.play_mode = ?
        AND g.id IN (SELECT r2.group_id FROM runs r2 WHERE r2.group_id IS NOT NULL AND r2.status <> 'refunded' AND ${w.sql})`,
    [kind, mode, ...w.params],
  );
  const byGroup = new Map<number, typeof rows>();
  for (const r of rows) {
    const id = Number(r.group_id);
    byGroup.set(id, [...(byGroup.get(id) ?? []), r]);
  }
  const out: Entry[] = [];
  for (const [groupId, members] of byGroup) {
    const g = members[0];
    const counted = members.filter((m) => Number(m.plays) === 1 && !Number(m.deleted) && m.run_status !== 'refunded');
    const dates = members
      .map((m) => m.play_date)
      .filter((d): d is string => !!d)
      .sort();
    const done = counted.map((m) => m.completed_at);
    const allDone = counted.length > 0 && done.every((d) => d != null);
    out.push({
      userId: null,
      groupId,
      name: g.group_name,
      score: groupAverage(counted.map((m) => ({ score: Number(m.run_score ?? 0), plays: true }))),
      mode: g.play_mode,
      completedAt: allDone ? new Date(Math.max(...done.map((d) => new Date(d as Date).getTime()))) : null,
      date: dates[0] ?? day,
      hidden: g.name_status === 'reported',
      flagged: counted.some((m) => !!Number(m.flagged)),
      memberIds: members.map((m) => Number(m.user_id)),
    });
  }
  return out;
}

// ── cache ──────────────────────────────────────────────────────────────────────────────────────
const cache = new Map<string, { at: number; board: Promise<Board> }>();

/** Drop every cached board (after a name report; AdminReview calls it after keep / replace / confirm / void). */
export function clearLeaderboardCache() {
  cache.clear();
}

async function board(
  db: Db,
  kind: BoardKind,
  period: BoardPeriod,
  mode: Mode,
  day: string,
  seasonId: number | null,
): Promise<Board> {
  const key = `${kind}|${period}|${mode}|${seasonId ?? ''}|${day}`;
  const t = Date.now();
  const hit = cache.get(key);
  if (hit && t - hit.at < BOARD_CACHE_MS) return hit.board;
  const p = (async () => {
    const all =
      kind === 'solo'
        ? await soloEntries(db, period, mode, day, seasonId)
        : await groupEntries(db, kind, period, mode, day, seasonId);
    return { all, ranked: rankEntries(all, kind, mode), builtAt: now() };
  })();
  cache.set(key, { at: t, board: p });
  // a failed build is not cached
  p.catch(() => cache.delete(key));
  for (const [k, v] of cache) if (t - v.at >= BOARD_CACHE_MS) cache.delete(k);
  return p;
}

// ── season ─────────────────────────────────────────────────────────────────────────────────────
async function resolveSeason(db: Db, requested: number | undefined): Promise<{ id: number; name: I18nText } | null> {
  type S = { id: number; name_th: string; name_en: string | null; name_zh: string | null };
  const cols = 'id, name_th, name_en, name_zh';
  let s: S | null;
  if (requested != null) {
    s = await one<S>(db, `SELECT ${cols} FROM seasons WHERE id = ?`, [requested]);
    if (!s) throw notFound('SEASON_NOT_FOUND');
  } else {
    const id = await seasonFor(db, now());
    s =
      id != null
        ? await one<S>(db, `SELECT ${cols} FROM seasons WHERE id = ?`, [id])
        : await one<S>(db, `SELECT ${cols} FROM seasons ORDER BY (status = 'live') DESC, starts_at DESC LIMIT 1`);
  }
  if (!s) return null;
  const name: I18nText = { th: s.name_th };
  if (s.name_en) name.en = s.name_en;
  if (s.name_zh) name.zh = s.name_zh;
  return { id: Number(s.id), name };
}

// ── response ───────────────────────────────────────────────────────────────────────────────────
const isMine = (e: Entry, kind: BoardKind, me: number | null) =>
  me != null && (kind === 'solo' ? e.userId === me : e.memberIds.includes(me));

function toRow(e: RankedEntry, kind: BoardKind, me: number | null): LeaderboardRow {
  return {
    rank: e.rank,
    name: e.name,
    score: e.score,
    mode: e.mode,
    is_me: isMine(e, kind, me),
    user_id: e.userId,
    group_id: e.groupId,
    date: e.showDate ? e.date : null,
  };
}

function mineOf(b: Board, kind: BoardKind, me: number): LeaderboardMine {
  const ranked = b.ranked.find((e) => isMine(e, kind, me));
  if (ranked)
    return {
      rank: ranked.rank,
      name: ranked.name,
      score: ranked.score,
      mode: ranked.mode,
      state: 'ranked',
      date: ranked.showDate ? ranked.date : null,
    };
  // not on the board: my best candidate that is waiting for review (score > 0), else "not played"
  const held = b.all
    .filter((e) => isMine(e, kind, me) && e.score > 0 && (e.hidden || e.flagged))
    .sort((a, c) => compareRows(toBoardRow(a, 0), toBoardRow(c, 0)))[0];
  if (held)
    return { rank: null, name: held.name, score: held.score, mode: held.mode, state: 'under_review', date: null };
  return { rank: null, name: null, score: null, mode: null, state: 'not_played', date: null };
}

export async function getLeaderboard(
  db: Db,
  s: Settings,
  opts: { kind: BoardKind; period: BoardPeriod; mode: Mode; season?: number; me: number | null },
): Promise<LeaderboardResponse> {
  const day = today(s);
  const season = opts.period === 'season' ? await resolveSeason(db, opts.season) : null;
  const b: Board =
    opts.period === 'season' && !season
      ? { ranked: [], all: [], builtAt: now() }
      : await board(db, opts.kind, opts.period, opts.mode, day, season?.id ?? null);
  return {
    kind: opts.kind,
    period: opts.period,
    mode: opts.mode,
    season,
    today: day,
    rows: b.ranked.slice(0, BOARD_TOP).map((e) => toRow(e, opts.kind, opts.me)),
    total: b.ranked.length,
    mine: opts.me != null ? mineOf(b, opts.kind, opts.me) : null,
    updated_at: b.builtAt.toISOString(),
  };
}
