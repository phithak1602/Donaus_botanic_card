export const DUEL_BOARD_PAIR_WINS_PER_DAY = 3;

export interface DuelPairWins {
  winner: number;
  loser: number;
  wins: number;
  last_at: Date;
}

export interface DuelStanding {
  user_id: number;
  wins: number;
  losses: number;
  last_win_at: Date | null;
}

export type RankedDuelStanding = DuelStanding & { rank: number };

export function duelStandings(pairs: readonly DuelPairWins[]): Map<number, DuelStanding> {
  const out = new Map<number, DuelStanding>();
  const of = (user_id: number): DuelStanding => {
    const found = out.get(user_id);
    if (found) return found;
    const fresh: DuelStanding = { user_id, wins: 0, losses: 0, last_win_at: null };
    out.set(user_id, fresh);
    return fresh;
  };
  for (const p of pairs) {
    const winner = of(p.winner);
    winner.wins += p.wins;
    if (!winner.last_win_at || p.last_at > winner.last_win_at) winner.last_win_at = p.last_at;
    of(p.loser).losses += p.wins;
  }
  return out;
}

const compareStandings = (a: DuelStanding, b: DuelStanding) =>
  b.wins - a.wins || a.losses - b.losses || (a.last_win_at?.getTime() ?? 0) - (b.last_win_at?.getTime() ?? 0);

export function rankDuelStandings(standings: Iterable<DuelStanding>): RankedDuelStanding[] {
  const list = [...standings].filter((s) => s.wins > 0).sort((a, b) => compareStandings(a, b) || a.user_id - b.user_id);
  const out: RankedDuelStanding[] = [];
  list.forEach((s, i) => {
    const prev = out[i - 1];
    out.push({ ...s, rank: prev && compareStandings(prev, s) === 0 ? prev.rank : i + 1 });
  });
  return out;
}
