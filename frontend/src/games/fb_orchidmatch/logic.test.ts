import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep, type Mode, type RawResult } from '@bcq/shared';
import { MAX_PAIRS, columnsFor, configFor, deal, designState, flip, hide, isComplete, resultOf, type MatchConfig, type MatchState } from './logic';

const D = DEFAULT_SETTINGS.difficulty.fb_orchidmatch;
const MODES: Mode[] = ['easy', 'medium', 'hard'];
const stepFor = (raw: RawResult, mode: Mode) => computeStep('fb_orchidmatch', raw, mode, DEFAULT_SETTINGS);

/** positions of each picture */
const pairsOf = (s: MatchState) => {
  const m = new Map<number, number[]>();
  s.cards.forEach((c, i) => m.set(c.face, [...(m.get(c.face) ?? []), i]));
  return [...m.values()];
};
/** perfect memory from the start: every pair at the first try */
function solvePerfect(cfg: MatchConfig, seed: number) {
  let s = deal(cfg, seed);
  for (const [a, b] of pairsOf(s)) s = flip(flip(s, a).state, b).state;
  return s;
}
/** a player with perfect memory who has to discover the cards (turns unknown cards, remembers what it saw) */
function solveRemembering(cfg: MatchConfig, seed: number) {
  let s = deal(cfg, seed);
  const seen = new Map<number, number>();
  const known = (i: number) => seen.has(i);
  const turn = (i: number) => {
    const r = flip(s, i);
    s = r.state;
    seen.set(i, s.cards[i].face);
    return r.outcome;
  };
  while (!isComplete(s, cfg)) {
    s = hide(s);
    const down = s.cards.map((c, i) => (c.state === 'down' ? i : -1)).filter((i) => i >= 0);
    // a pair already known?
    const pair = down.find((i) => known(i) && down.some((j) => j !== i && known(j) && seen.get(j) === seen.get(i)));
    if (pair != null) {
      turn(pair);
      turn(down.find((j) => j !== pair && known(j) && seen.get(j) === seen.get(pair))!);
      continue;
    }
    const first = down.find((i) => !known(i))!;
    const face = s.cards[first].face;
    turn(first);
    const match = down.find((j) => j !== first && known(j) && seen.get(j) === face);
    turn(match ?? down.find((j) => j !== first && !known(j))!);
  }
  return s;
}

describe('fb_orchidmatch config + deal', () => {
  it('reads the 3 modes from settings', () => {
    expect(configFor(D.easy)).toEqual({ seconds: 90, pairs: 6 });
    expect(configFor(D.medium)).toEqual({ seconds: 75, pairs: 8 });
    expect(configFor(D.hard)).toEqual({ seconds: 60, pairs: 10 });
  });
  it('keeps pairs within the pictures there are', () => {
    expect(configFor({ pairs: 30 }).pairs).toBe(MAX_PAIRS);
    expect(configFor({ pairs: 0 }).pairs).toBe(2);
    expect(configFor({}).pairs).toBe(8);
  });
  it('deals every picture twice, face down, the same for the same seed', () => {
    for (const m of MODES) {
      const cfg = configFor(D[m]);
      const s = deal(cfg, 5);
      expect(s.cards).toHaveLength(cfg.pairs * 2);
      expect(s.cards.every((c) => c.state === 'down')).toBe(true);
      for (let f = 0; f < cfg.pairs; f++) expect(s.cards.filter((c) => c.face === f)).toHaveLength(2);
    }
    const cfg = configFor(D.medium);
    expect(deal(cfg, 5)).toEqual(deal(cfg, 5));
    expect(deal(cfg, 5)).not.toEqual(deal(cfg, 6));
  });
  it('3 columns up to 12 cards (design), 4 above', () => {
    expect(columnsFor(12)).toBe(3);
    expect(columnsFor(16)).toBe(4);
    expect(columnsFor(20)).toBe(4);
  });
});

describe('fb_orchidmatch rules', () => {
  const cfg = configFor(D.easy);
  const s0 = deal(cfg, 9);
  const [[a1, a2], [b1]] = pairsOf(s0);

  it('two of the same picture stay up as matched', () => {
    const r1 = flip(s0, a1);
    expect(r1.outcome).toBe('first');
    const r2 = flip(r1.state, a2);
    expect(r2.outcome).toBe('match');
    expect(r2.state.cards[a1].state).toBe('done');
    expect(r2.state.cards[a2].state).toBe('done');
    expect(r2.state).toMatchObject({ pairsFound: 1, flips: 2, open: [], misses: 0 });
  });
  it('two different pictures stay open until hidden (or a third card is tapped)', () => {
    const r = flip(flip(s0, a1).state, b1);
    expect(r.outcome).toBe('mismatch');
    expect(r.state.open).toEqual([a1, b1]);
    expect(r.state.misses).toBe(1);
    const h = hide(r.state);
    expect(h.cards[a1].state).toBe('down');
    expect(h.open).toEqual([]);
    expect(h.flips).toBe(2);
    // third card: the two turn back first, the new one is the first of the next try
    const c = s0.cards.findIndex((_, i) => i !== a1 && i !== b1 && i !== a2);
    const r3 = flip(r.state, c);
    expect(r3.outcome).toBe('first');
    expect(r3.state.open).toEqual([c]);
    expect(r3.state.cards[a1].state).toBe('down');
    expect(r3.state.flips).toBe(3);
  });
  it('tapping a card that is up or matched does nothing (no flip counted)', () => {
    const r1 = flip(s0, a1).state;
    expect(flip(r1, a1)).toEqual({ state: r1, outcome: 'ignored' });
    const done = flip(r1, a2).state;
    expect(flip(done, a2).outcome).toBe('ignored');
    expect(flip(done, 999).outcome).toBe('ignored');
  });
  it('complete when every pair is found', () => {
    expect(isComplete(solvePerfect(cfg, 3), cfg)).toBe(true);
    expect(isComplete(s0, cfg)).toBe(false);
  });
  it('design preset = 6 pairs, 3 found, 14 cards turned, 2 open', () => {
    const d = designState();
    expect(d.cards).toHaveLength(12);
    expect(d.cards.filter((c) => c.state === 'done')).toHaveLength(4);
    expect(d.cards.filter((c) => c.state === 'open')).toHaveLength(2);
    expect([d.pairsFound, d.flips]).toEqual([3, 14]);
  });
});

describe('fb_orchidmatch result → step (shared moves_time: par flips = pairs × 3, par time = 75 % of the clock)', () => {
  for (const m of MODES) {
    it(`${m}: every pair at the first try, quickly → step 10`, () => {
      const cfg = configFor(D[m]);
      const s = solvePerfect(cfg, 1);
      const raw = resultOf(cfg, s, 20_000, false, {});
      expect(raw.extra).toMatchObject({ pairsFound: cfg.pairs, flips: cfg.pairs * 2, seconds: 20, pairs: cfg.pairs, time_up: 0 });
      expect(stepFor(raw, m)).toBe(10);
    });
    it(`${m}: discovering the cards with a perfect memory → step 8–10`, () => {
      const cfg = configFor(D[m]);
      for (const seed of [1, 2, 3, 4]) {
        const s = solveRemembering(cfg, seed);
        const step = stepFor(resultOf(cfg, s, cfg.seconds * 500, false, {}), m);
        expect(step).toBeGreaterThanOrEqual(8);
      }
    });
  }
  it('solved but with many flips and slow → never below 5', () => {
    const cfg = configFor(D.medium);
    const s = { ...solvePerfect(cfg, 1), flips: 200 };
    expect(stepFor(resultOf(cfg, s, 74_000, false, {}), 'medium')).toBe(5);
  });
  it('over par: −1 per started 25 % of par flips, −1 per started 20 % of par time', () => {
    const cfg = configFor(D.easy); // par flips 18, par time 67.5 s
    const s = solvePerfect(cfg, 1);
    expect(stepFor(resultOf(cfg, { ...s, flips: 22 }, 30_000, false, {}), 'easy')).toBe(9);
    expect(stepFor(resultOf(cfg, { ...s, flips: 18 }, 75_000, false, {}), 'easy')).toBe(9);
  });
  it('not solved (time up / ดูผล early) → up to 4 by pairs found', () => {
    const cfg = configFor(D.hard);
    let s = deal(cfg, 2);
    for (const [a, b] of pairsOf(s).slice(0, 5)) s = flip(flip(s, a).state, b).state;
    const raw = resultOf(cfg, s, 60_000, true, {});
    expect(raw.rawScore).toBe(5);
    expect(raw.extra!.time_up).toBe(1);
    expect(stepFor(raw, 'hard')).toBe(2);
    expect(stepFor(resultOf(cfg, deal(cfg, 2), 5000, false, {}), 'hard')).toBe(0);
  });
});
