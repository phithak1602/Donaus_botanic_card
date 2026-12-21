import { describe, expect, it } from 'vitest';
import { duelStandings, rankDuelStandings, type DuelPairWins } from '@bcq/shared';

const at = (hhmm: string) => new Date(`2027-01-15T${hhmm}:00+07:00`);
const pair = (winner: number, loser: number, wins: number, last: string): DuelPairWins => ({
  winner,
  loser,
  wins,
  last_at: at(last),
});
const order = (rows: { user_id: number; rank: number }[]) => rows.map((r) => [r.rank, r.user_id]);

describe('duelStandings', () => {
  it('adds up wins and losses per player and keeps the time of the last counted win', () => {
    const s = duelStandings([pair(1, 2, 3, '10:00'), pair(1, 3, 1, '11:00'), pair(2, 1, 2, '09:00')]);
    expect(s.get(1)).toEqual({ user_id: 1, wins: 4, losses: 2, last_win_at: at('11:00') });
    expect(s.get(2)).toEqual({ user_id: 2, wins: 2, losses: 3, last_win_at: at('09:00') });
    expect(s.get(3)).toEqual({ user_id: 3, wins: 0, losses: 1, last_win_at: null });
  });
});

describe('rankDuelStandings', () => {
  const s = (user_id: number, wins: number, losses: number, last: string | null) => ({
    user_id,
    wins,
    losses,
    last_win_at: last ? at(last) : null,
  });

  it('orders by wins, then fewer losses, then who got there first', () => {
    const ranked = rankDuelStandings([
      s(1, 2, 0, '09:00'),
      s(2, 5, 4, '12:00'),
      s(3, 5, 1, '15:00'),
      s(4, 5, 1, '14:00'),
    ]);
    expect(order(ranked)).toEqual([
      [1, 4],
      [2, 3],
      [3, 2],
      [4, 1],
    ]);
  });

  it('a full tie shares the rank and the next player skips it', () => {
    const ranked = rankDuelStandings([s(9, 1, 3, '10:00'), s(7, 2, 1, '10:00'), s(5, 2, 1, '10:00')]);
    expect(order(ranked)).toEqual([
      [1, 5],
      [1, 7],
      [3, 9],
    ]);
  });

  it('leaves out players without a win', () => {
    expect(rankDuelStandings([s(1, 0, 4, null)])).toEqual([]);
  });
});
