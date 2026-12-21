import type {
  DuelBoardMine,
  DuelBoardPeriod,
  DuelBoardResponse,
  DuelRankResponse,
  DuelStanding,
  DuelTier,
  RankedDuelStanding,
} from '@bcq/shared';
import {
  BOARD_TOP,
  DUEL_BOARD_PAIR_WINS_PER_DAY,
  DUEL_TIERS,
  duelStandings,
  duelTierOf,
  nextDuelTier,
  rankDuelStandings,
} from '@bcq/shared';
import { one, q, type Db } from '../../db';
import { now } from '../../lib/time';
import { resolveSeason, type BoardSeason } from './season';

export const DUEL_BOARD_CACHE_MS = 60_000;

interface DuelBoard {
  ranked: (RankedDuelStanding & { name: string })[];
  standings: Map<number, DuelStanding>;
  builtAt: Date;
}

const cache = new Map<string, { at: number; board: Promise<DuelBoard> }>();

export function clearDuelBoardCache() {
  cache.clear();
}

const winsWithinDayLimit = (filter: string) => `
  SELECT d.id, d.winner, d.loser, d.ended_at,
         ROW_NUMBER() OVER (PARTITION BY d.winner, d.loser, DATE(d.ended_at + INTERVAL 7 HOUR)
                            ORDER BY d.ended_at, d.id) AS nth
    FROM (SELECT m.id, m.ended_at, m.winner_user_id AS winner,
                 IF(m.winner_user_id = m.p1_user_id, m.p2_user_id, m.p1_user_id) AS loser
            FROM matches m
           WHERE m.status = 'finished' AND m.match_mode IN ('friend', 'random')
             AND m.winner_user_id IS NOT NULL AND m.p2_user_id IS NOT NULL
             ${filter}
             AND EXISTS (SELECT 1 FROM match_turns t
                          WHERE t.match_id = m.id AND t.p1_atk_final > 0 AND t.p2_atk_final > 0)) d`;

async function build(db: Db, season: BoardSeason | null): Promise<DuelBoard> {
  const rows = await q<{
    winner: number;
    loser: number;
    wins: number;
    last_at: Date;
    nickname: string;
    listed: number;
  }>(
    db,
    `SELECT c.winner, c.loser, COUNT(*) AS wins, MAX(c.ended_at) AS last_at, u.nickname,
            (u.nickname_status <> 'reported' AND u.deleted_at IS NULL) AS listed
       FROM (${winsWithinDayLimit(season ? 'AND m.ended_at BETWEEN ? AND ?' : '')}) c
       JOIN users u ON u.id = c.winner
      WHERE c.nth <= ?
      GROUP BY c.winner, c.loser, u.nickname, u.nickname_status, u.deleted_at`,
    [...(season ? [season.startsAt, season.endsAt] : []), DUEL_BOARD_PAIR_WINS_PER_DAY],
  );
  const names = new Map<number, string>();
  for (const r of rows) if (Number(r.listed)) names.set(Number(r.winner), r.nickname);
  const standings = duelStandings(
    rows.map((r) => ({
      winner: Number(r.winner),
      loser: Number(r.loser),
      wins: Number(r.wins),
      last_at: new Date(r.last_at),
    })),
  );
  const listed = [...standings.values()].filter((s) => names.has(s.user_id));
  return {
    ranked: rankDuelStandings(listed).map((s) => ({ ...s, name: names.get(s.user_id) ?? '' })),
    standings,
    builtAt: now(),
  };
}

function cachedBoard(db: Db, period: DuelBoardPeriod, season: BoardSeason | null): Promise<DuelBoard> {
  const key = `${period}|${season?.id ?? ''}`;
  const t = Date.now();
  const hit = cache.get(key);
  if (hit && t - hit.at < DUEL_BOARD_CACHE_MS) return hit.board;
  const board = build(db, season);
  cache.set(key, { at: t, board });
  board.catch(() => cache.delete(key));
  for (const [k, v] of cache) if (t - v.at >= DUEL_BOARD_CACHE_MS) cache.delete(k);
  return board;
}

function mineOf(b: DuelBoard, me: number, tier: DuelTier | null): DuelBoardMine {
  const s = b.standings.get(me);
  const score = { wins: s?.wins ?? 0, losses: s?.losses ?? 0, tier };
  if (!score.wins) return { rank: null, ...score, state: 'no_wins' };
  const ranked = b.ranked.find((r) => r.user_id === me);
  if (!ranked) return { rank: null, ...score, state: 'under_review' };
  return { rank: ranked.rank, ...score, state: 'ranked' };
}

export async function getDuelBoard(
  db: Db,
  period: DuelBoardPeriod,
  me: number | null,
  tierWins: readonly number[],
): Promise<DuelBoardResponse> {
  const current = await resolveSeason(db);
  const seasonBoard: DuelBoard = current
    ? await cachedBoard(db, 'season', current)
    : { ranked: [], standings: new Map(), builtAt: now() };
  const b = period === 'season' ? seasonBoard : await cachedBoard(db, period, null);
  const season = period === 'season' ? current : null;
  const tierOf = (id: number) => duelTierOf(seasonBoard.standings.get(id)?.wins ?? 0, tierWins);
  return {
    period,
    season: season && { id: season.id, name: season.name },
    rows: b.ranked.slice(0, BOARD_TOP).map((r) => ({
      rank: r.rank,
      name: r.name,
      wins: r.wins,
      losses: r.losses,
      tier: tierOf(r.user_id),
      is_me: r.user_id === me,
      user_id: r.user_id,
    })),
    total: b.ranked.length,
    mine: me != null ? mineOf(b, me, tierOf(me)) : null,
    updated_at: b.builtAt.toISOString(),
  };
}

export async function getDuelRank(
  db: Db,
  me: number,
  matchId: number | null,
  tierWins: readonly number[],
): Promise<DuelRankResponse> {
  const season = await resolveSeason(db);
  const row = season
    ? await one<{ wins: number; nth_win: number | null }>(
        db,
        `SELECT COUNT(*) AS wins, MAX(IF(w.id = ?, w.nth_win, NULL)) AS nth_win
           FROM (SELECT c.id, ROW_NUMBER() OVER (ORDER BY c.ended_at, c.id) AS nth_win
                   FROM (${winsWithinDayLimit('AND (m.p1_user_id = ? OR m.p2_user_id = ?) AND m.winner_user_id = ? AND m.ended_at BETWEEN ? AND ?')}) c
                  WHERE c.nth <= ?) w`,
        [matchId ?? 0, me, me, me, season.startsAt, season.endsAt, DUEL_BOARD_PAIR_WINS_PER_DAY],
      )
    : null;
  const wins = Number(row?.wins ?? 0);
  const nthWin = Number(row?.nth_win ?? 0);
  return {
    season: season && { id: season.id, name: season.name },
    wins,
    tier: duelTierOf(wins, tierWins),
    next: nextDuelTier(wins, tierWins),
    tiers: DUEL_TIERS.map((tier, i) => ({ tier, wins: tierWins[i] })),
    promoted_to: tierWins.includes(nthWin) ? duelTierOf(nthWin, tierWins) : null,
  };
}
