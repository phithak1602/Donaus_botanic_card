import { describe, expect, it } from 'vitest';
import { DUEL_TIERS, DUEL_TIER_WINS, duelTierOf, duelTierWins, nextDuelTier } from '@bcq/shared';
import seed from '../defaults.generated.json';

const MIN = [1, 5, 15, 30, 60];

describe('duelTierOf', () => {
  it('reaches a tier exactly at its number of wins', () => {
    const at = (wins: number) => duelTierOf(wins, MIN);
    expect([0, 1, 4, 5, 14, 15, 29, 30, 59, 60, 500].map(at)).toEqual([
      null,
      'seed',
      'seed',
      'sprout',
      'sprout',
      'bush',
      'bush',
      'tree',
      'tree',
      'king',
      'king',
    ]);
  });
});

describe('nextDuelTier', () => {
  it('says which tier comes next and how many wins are left', () => {
    expect(nextDuelTier(0, MIN)).toEqual({ tier: 'seed', wins: 1, left: 1 });
    expect(nextDuelTier(18, MIN)).toEqual({ tier: 'tree', wins: 30, left: 12 });
  });

  it('nothing comes after the top tier', () => {
    expect(nextDuelTier(60, MIN)).toBeNull();
  });
});

describe('duelTierWins', () => {
  it('reads the settings row', () => {
    expect(duelTierWins({ wins: [2, 4, 8, 16, 32] })).toEqual([2, 4, 8, 16, 32]);
  });

  it('uses the default numbers when the row is missing or cannot be a ladder', () => {
    for (const bad of [
      undefined,
      null,
      [],
      { wins: [1, 5, 15, 30] },
      { wins: [1, 5, 5, 30, 60] },
      { wins: [0, 5, 15, 30, 60] },
      { wins: [1, 5, 15, 30, 60.5] },
      { wins: ['1', 5, 15, 30, 60] },
    ])
      expect(duelTierWins(bad)).toEqual(DUEL_TIER_WINS);
  });

  it('the default numbers are the ones in seed.sql, one per tier', () => {
    expect((seed as Record<string, unknown>).duel_tiers).toEqual({ wins: MIN });
    expect(DUEL_TIER_WINS).toEqual(MIN);
    expect(DUEL_TIERS).toHaveLength(MIN.length);
  });
});
