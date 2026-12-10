import { describe, expect, it } from 'vitest';
import { designPuzzle, flow, gridForLevel, hintTile, makePuzzle, openings, tap, N, E, S, W } from './logic';

const solve = (p: ReturnType<typeof makePuzzle>) => {
  let q = p;
  for (let guard = 0; guard < 200; guard++) {
    const h = hintTile(q);
    if (h == null) break;
    q = tap(q, h);
  }
  return q;
};

describe('pipes logic', () => {
  it('rotates openings clockwise', () => {
    expect(openings({ kind: 'straight', rot: 0 })).toBe(N | S);
    expect(openings({ kind: 'straight', rot: 90 })).toBe(E | W);
    expect(openings({ kind: 'corner', rot: 0 })).toBe(N | E);
    expect(openings({ kind: 'corner', rot: 90 })).toBe(E | S);
    expect(openings({ kind: 'corner', rot: 180 })).toBe(S | W);
    expect(openings({ kind: 'corner', rot: 270 })).toBe(W | N);
  });

  it.each([3, 4, 5])('generates an unsolved but solvable %i×%i puzzle', (n) => {
    for (let seed = 1; seed <= 40; seed++) {
      const p = makePuzzle(n, seed);
      expect(p.tiles).toHaveLength(n * n);
      expect(flow(p).solved).toBe(false);
      expect(flow(solve(p)).solved).toBe(true);
    }
  });

  it('is deterministic for a seed', () => {
    expect(makePuzzle(4, 42)).toEqual(makePuzzle(4, 42));
  });

  it('grid size follows grid_from → grid_to over the levels', () => {
    const med = { levels: 5, grid_from: 3, grid_to: 4 };
    expect([0, 1, 2, 3, 4].map((k) => gridForLevel(med, k))).toEqual([3, 3, 4, 4, 4]);
    expect([0, 4].map((k) => gridForLevel({ levels: 5, grid_from: 4, grid_to: 5 }, k))).toEqual([4, 5]);
    expect(gridForLevel({ levels: 5, grid_from: 3, grid_to: 3 }, 4)).toBe(3);
  });

  it('design state: water reaches 4 tiles and the hint is the blocking tile', () => {
    const { puzzle, hint } = designPuzzle();
    expect([...flow(puzzle).wet].sort((a, b) => a - b)).toEqual([1, 5, 6, 10]);
    expect(hintTile(puzzle)).toBe(hint);
    expect(flow(tap(puzzle, hint)).solved).toBe(true);
  });
});
