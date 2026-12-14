// Duel persistence (matches, match_turns) and GP (04 §5: win +duel_win, at most duel_daily_cap per Bangkok day,
// bots give nothing). The finished match, its turns and the ledger row are written in one transaction.
import type {
  BotLevel,
  DuelEndReason,
  DuelGpToday,
  DuelHistoryItem,
  DuelHistoryResponse,
  DuelMatchDetail,
  DuelMode,
  DuelOutcome,
  DuelSide,
  DuelSlotCard,
  DuelTurnSide,
  DuelTurnView,
  Settings,
} from '@bcq/shared';
import { DUEL_BOTS, DUEL_TROPHIES, afterTurn, duelTrophies, duelWinGp } from '@bcq/shared';
import { exec, json, one, q, tx, type Db } from '../../db';
import { addGp, balance, lockUser, sumFor } from '../../lib/ledger';
import { now, startOfToday } from '../../lib/time';
import { contentSeason } from '../stations/content';
import type { DuelConfig } from './config';
import type { EndInfo, Match, TurnRec } from './engine';

const DAY_MS = 86_400_000;

/** GP from duels in the player's current Bangkok day. */
export async function duelGpToday(db: Db, userId: number, s: Settings, c: DuelConfig): Promise<DuelGpToday> {
  const start = startOfToday(s);
  const earned = await sumFor(db, userId, 'duel', 'AND created_at >= ? AND created_at < ?', [start, new Date(start.getTime() + DAY_MS)]);
  const cap = c.gp.duel_daily_cap;
  return { earned, cap, left: Math.max(0, cap - earned) };
}

/** Deck snapshot stored in matches.p1_deck / p2_deck: the 5 cards + the turn numbers each was played in. */
type StoredCard = DuelSlotCard & { played?: number[] };

export async function createMatchRow(
  db: Db,
  m: { mode: DuelMode; roomCode: string | null; botLevel: BotLevel | null; p1: number; p2: number | null; p1Deck: DuelSlotCard[]; p2Deck: DuelSlotCard[]; habitat: boolean },
): Promise<number> {
  const r = await exec(
    db,
    `INSERT INTO matches (match_mode, room_code, bot_level, p1_user_id, p2_user_id, p1_deck, p2_deck, habitat_bonus, status, started_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'playing', ?)`,
    [m.mode, m.roomCode, m.botLevel, m.p1, m.p2, JSON.stringify(m.p1Deck), JSON.stringify(m.p2Deck), m.habitat ? 1 : 0, now()],
  );
  return r.insertId;
}

/** Matches left 'playing' by a restart can never finish: mark them abandoned (no GP). */
export async function abandonStale(db: Db, keep: number[]): Promise<number> {
  const r = await exec(
    db,
    `UPDATE matches SET status = 'abandoned', ended_at = ? WHERE status IN ('waiting','playing')${keep.length ? ' AND id NOT IN (?)' : ''}`,
    keep.length ? [now(), keep] : [now()],
  );
  return r.affectedRows;
}

export interface FinishResult {
  /** GP paid to the winner (0 when none) */
  gp: number;
  winnerUserId: number | null;
}

export const playedATurn = (turns: readonly TurnRec[]) => turns.some((t) => !t.p1.forfeit && !t.p2.forfeit);

/** Save the finished match + turns, pay the winner's GP (same transaction). */
export async function finishMatch(m: Match, end: EndInfo, s: Settings, c: DuelConfig): Promise<FinishResult> {
  return tx(async (conn) => {
    for (const t of m.turns) {
      await exec(
        conn,
        `INSERT INTO match_turns (match_id, turn_no, p1_card, p2_card, p1_atk_final, p2_atk_final, p1_random, p2_random, result, revealed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          m.id,
          t.no,
          t.p1.slot != null ? m.players.p1.hand[t.p1.slot].card_id : null,
          t.p2.slot != null ? m.players.p2.hand[t.p2.slot].card_id : null,
          t.outcome.p1Atk,
          t.outcome.p2Atk,
          t.p1.random ? 1 : 0,
          t.p2.random ? 1 : 0,
          t.outcome.result,
          t.at,
        ],
      );
    }
    const deckOf = (side: DuelSide): StoredCard[] =>
      m.players[side].hand.map((card, i) => ({ ...card, played: m.turns.filter((t) => t[side].slot === i).map((t) => t.no) }));
    const winnerUserId = end.winner ? m.players[end.winner].userId : null;
    let gp = 0;
    if (end.status === 'finished' && winnerUserId != null && !m.isBot && playedATurn(m.turns)) {
      await lockUser(conn, winnerUserId);
      const today = await duelGpToday(conn, winnerUserId, s, c);
      gp = duelWinGp(today.earned, false, c.gp);
      if (gp > 0) {
        await addGp(conn, {
          userId: winnerUserId,
          delta: gp,
          reason: 'duel',
          refType: 'match',
          refId: m.id,
          seasonId: await contentSeason(conn, now()),
        });
      }
    }
    await exec(
      conn,
      `UPDATE matches SET winner_user_id = ?, winner_side = ?, score = ?, status = ?, gp_awarded = ?, ended_at = ?, p1_deck = ?, p2_deck = ?
        WHERE id = ?`,
      [
        winnerUserId,
        end.status === 'abandoned' ? null : (end.winner ?? 'none'),
        `${m.score.p1}-${m.score.p2}`,
        end.status,
        gp,
        now(),
        JSON.stringify(deckOf('p1')),
        JSON.stringify(deckOf('p2')),
        m.id,
      ],
    );
    return { gp, winnerUserId };
  });
}

export const gpBalance = (db: Db, userId: number) => balance(db, userId);

// ── history ─────────────────────────────────────────────────────────────────────────────────

interface MatchRow {
  id: number;
  match_mode: DuelMode;
  bot_level: BotLevel | null;
  p1_user_id: number;
  p2_user_id: number | null;
  p1_deck: unknown;
  p2_deck: unknown;
  winner_side: DuelSide | 'none' | null;
  score: string | null;
  status: 'waiting' | 'playing' | 'finished' | 'abandoned';
  gp_awarded: number;
  ended_at: Date | null;
  n1: string | null;
  s1: string | null;
  n2: string | null;
  s2: string | null;
}

interface TurnRow {
  match_id: number;
  turn_no: number;
  p1_card: number | null;
  p2_card: number | null;
  p1_atk_final: number;
  p2_atk_final: number;
  p1_random: number;
  p2_random: number;
  result: 'p1' | 'p2' | 'draw';
}

const MATCH_COLS = `m.id, m.match_mode, m.bot_level, m.p1_user_id, m.p2_user_id, m.p1_deck, m.p2_deck, m.winner_side, m.score,
  m.status, m.gp_awarded, m.ended_at, u1.nickname AS n1, u1.nickname_status AS s1, u2.nickname AS n2, u2.nickname_status AS s2`;
const MATCH_FROM = 'FROM matches m JOIN users u1 ON u1.id = m.p1_user_id LEFT JOIN users u2 ON u2.id = m.p2_user_id';

const mySide = (r: MatchRow, userId: number): DuelSide => (Number(r.p1_user_id) === userId ? 'p1' : 'p2');
const flip = (s: DuelSide): DuelSide => (s === 'p1' ? 'p2' : 'p1');

function outcome(r: MatchRow, side: DuelSide): DuelOutcome | 'abandoned' {
  if (r.status === 'abandoned') return 'abandoned';
  if (!r.winner_side || r.winner_side === 'none') return 'draw';
  return r.winner_side === side ? 'win' : 'lose';
}

/** How a stored match ended, rebuilt from its turns (no column for it): replay afterTurn over the turns. */
function endReason(r: MatchRow, turns: TurnRow[], c: DuelConfig): DuelEndReason | null {
  if (r.status === 'abandoned') return 'abandoned';
  if (r.status !== 'finished') return null;
  if (r.winner_side === 'none') return 'sudden_death_limit';
  const score = { p1: 0, p2: 0 };
  const missed = { p1: 0, p2: 0 };
  let regular = 0;
  let sudden = 0;
  let last: 'p1' | 'p2' | 'draw' = 'draw';
  for (const t of turns) {
    if (t.result !== 'draw') score[t.result] += 1;
    // a forfeited turn = no card and ATK 0 (a seedling or a bot card always has ATK)
    if (t.p1_card == null && Number(t.p1_atk_final) === 0) missed.p1 += 1;
    if (t.p2_card == null && Number(t.p2_atk_final) === 0) missed.p2 += 1;
    if (t.turn_no > c.duel.turns) sudden += 1;
    else regular += 1;
    last = t.result;
  }
  if (!turns.length) return 'forfeit';
  const a = afterTurn({ score, regularTurnsPlayed: regular, suddenTurnsPlayed: sudden, lastResult: last, missed }, c.duel, c.live);
  if (a.next === 'finished' && a.winner === r.winner_side) return a.reason;
  return 'forfeit';
}

function opponentOf(r: MatchRow, side: DuelSide): DuelHistoryItem['opponent'] {
  if (r.match_mode === 'bot' || r.p2_user_id == null) {
    const lvl = r.bot_level ?? 'easy';
    return { nickname: DUEL_BOTS[lvl].nickname_th, is_bot: true, bot_level: r.bot_level };
  }
  const o = flip(side);
  const name = o === 'p1' ? r.n1 : r.n2;
  const status = o === 'p1' ? r.s1 : r.s2;
  return { nickname: status === 'reported' ? null : name, is_bot: false, bot_level: null };
}

function scoreFor(r: MatchRow, side: DuelSide): string {
  const [a, b] = (r.score ?? '0-0').split('-');
  return side === 'p1' ? `${a}-${b}` : `${b}-${a}`;
}

function item(r: MatchRow, userId: number, turns: TurnRow[], c: DuelConfig): DuelHistoryItem {
  const side = mySide(r, userId);
  const res = outcome(r, side);
  return {
    match_id: Number(r.id),
    mode: r.match_mode,
    bot_level: r.bot_level,
    opponent: opponentOf(r, side),
    result: res,
    score: scoreFor(r, side),
    sudden_death: turns.some((t) => t.turn_no > c.duel.turns),
    end_reason: endReason(r, turns, c),
    gp_awarded: res === 'win' ? Number(r.gp_awarded) : 0,
    ended_at: r.ended_at ? new Date(r.ended_at).toISOString() : null,
  };
}

async function turnsOf(db: Db, ids: number[]): Promise<Map<number, TurnRow[]>> {
  const out = new Map<number, TurnRow[]>();
  if (!ids.length) return out;
  const rows = await q<TurnRow>(db, 'SELECT * FROM match_turns WHERE match_id IN (?) ORDER BY match_id, turn_no', [ids]);
  for (const t of rows) {
    const k = Number(t.match_id);
    if (!out.has(k)) out.set(k, []);
    out.get(k)!.push(t);
  }
  return out;
}

export async function duelHistory(
  db: Db,
  userId: number,
  limit: number,
  s: Settings,
  c: DuelConfig,
  active: DuelHistoryResponse['active'],
): Promise<DuelHistoryResponse> {
  // every ended match (oldest first) for stats and trophies; a player has few matches a day
  const all = await q<MatchRow>(
    db,
    `SELECT ${MATCH_COLS} ${MATCH_FROM}
      WHERE (m.p1_user_id = ? OR m.p2_user_id = ?) AND m.status IN ('finished','abandoned')
      ORDER BY m.ended_at, m.id`,
    [userId, userId],
  );
  const finished = all.filter((r) => r.status === 'finished');
  const res = finished.map((r) => outcome(r, mySide(r, userId)) as DuelOutcome);
  const tro = duelTrophies(
    finished.map((r, i) => ({ result: res[i], bot_level: r.match_mode === 'bot' ? r.bot_level : null, ended_at: new Date(r.ended_at ?? 0).toISOString() })),
  );
  // a practice match against a bot the player left (abandoned) is not shown at all
  const recentRows = all
    .filter((r) => !(r.status === 'abandoned' && r.match_mode === 'bot'))
    .slice(-limit)
    .reverse();
  const turns = await turnsOf(
    db,
    recentRows.map((r) => Number(r.id)),
  );
  return {
    stats: {
      played: finished.length,
      wins: res.filter((x) => x === 'win').length,
      losses: res.filter((x) => x === 'lose').length,
      draws: res.filter((x) => x === 'draw').length,
    },
    gp_today: await duelGpToday(db, userId, s, c),
    trophies: DUEL_TROPHIES.map((id) => ({ id, earned: tro[id] != null, earned_at: tro[id] })),
    recent: recentRows.map((r) => item(r, userId, turns.get(Number(r.id)) ?? [], c)),
    active,
  };
}

/** One match of the player (404 → null). */
export async function duelDetail(db: Db, userId: number, matchId: number, s: Settings, c: DuelConfig): Promise<DuelMatchDetail | null> {
  const r = await one<MatchRow>(db, `SELECT ${MATCH_COLS} ${MATCH_FROM} WHERE m.id = ? AND (m.p1_user_id = ? OR m.p2_user_id = ?)`, [
    matchId,
    userId,
    userId,
  ]);
  if (!r) return null;
  const turns = (await turnsOf(db, [Number(r.id)])).get(Number(r.id)) ?? [];
  const side = mySide(r, userId);
  const decks: Record<DuelSide, StoredCard[]> = { p1: json<StoredCard[]>(r.p1_deck, []), p2: json<StoredCard[]>(r.p2_deck, []) };
  const cardAt = (sd: DuelSide, no: number): DuelSlotCard | null => {
    const c0 = decks[sd].find((x) => Array.isArray(x.played) && x.played.includes(no));
    if (!c0) return null;
    const { played: _played, ...card } = c0;
    return card;
  };
  const sideView = (t: TurnRow, sd: DuelSide): DuelTurnSide => {
    const card = cardAt(sd, t.turn_no);
    const atk = Number(sd === 'p1' ? t.p1_atk_final : t.p2_atk_final);
    return {
      card,
      atk_final: atk,
      bonus: card ? atk !== card.atk : false,
      random: !!(sd === 'p1' ? t.p1_random : t.p2_random),
      forfeit: !card && atk === 0,
    };
  };
  const views: DuelTurnView[] = turns.map((t) => ({
    no: t.turn_no,
    sudden_death: t.turn_no > c.duel.turns,
    you: sideView(t, side),
    opponent: sideView(t, flip(side)),
    result: t.result === 'draw' ? 'draw' : t.result === side ? 'win' : 'lose',
  }));
  return {
    ...item(r, userId, turns, c),
    status: r.status === 'waiting' ? 'playing' : r.status,
    turns: views,
    gp_today: await duelGpToday(db, userId, s, c),
  };
}
