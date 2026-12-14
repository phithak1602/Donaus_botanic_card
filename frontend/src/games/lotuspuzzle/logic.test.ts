import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep, type Mode } from '@bcq/shared';
import {
  DESIGN,
  GAP,
  SCRAMBLE_DEFAULT,
  canMove,
  correctRatio,
  gapOf,
  gridOf,
  inPlace,
  isSolvable,
  isSolved,
  makePuzzle,
  movable,
  neighbours,
  newPlay,
  pieceForDir,
  pieceOffset,
  result,
  scrambleOf,
  showNumbers,
  slide,
  solvedBoard,
  step,
  swipeOk,
  tap,
  type Play,
} from './logic';

const params = (m: Mode) => DEFAULT_SETTINGS.difficulty.lotuspuzzle[m];
const stepOf = (raw: ReturnType<typeof result>, m: Mode) => computeStep('lotuspuzzle', raw, m, DEFAULT_SETTINGS);
const playAll = (p: Play, cells: number[]) => cells.reduce((q, i) => tap(q, i), p);

describe('difficulty params (settings.difficulty.lotuspuzzle)', () => {
  it('easy 3×3 with numbers, medium 3×3, hard 4×4, all 180 s', () => {
    expect(gridOf(params('easy'))).toBe(3);
    expect(showNumbers(params('easy'))).toBe(true);
    expect(gridOf(params('medium'))).toBe(3);
    expect(showNumbers(params('medium'))).toBe(false);
    expect(gridOf(params('hard'))).toBe(4);
    expect(showNumbers(params('hard'))).toBe(false);
    for (const m of ['easy', 'medium', 'hard'] as Mode[]) expect(params(m).seconds).toBe(180);
  });
  it('falls back to 3×3 and clamps odd values', () => {
    expect(gridOf({})).toBe(3);
    expect(gridOf({ grid: 99 })).toBe(6);
    expect(gridOf({ grid: 1 })).toBe(2);
  });
  it('scramble depth: default per grid, overridable by settings', () => {
    expect(scrambleOf({}, 3)).toBe(SCRAMBLE_DEFAULT[3]);
    expect(scrambleOf({}, 4)).toBe(SCRAMBLE_DEFAULT[4]);
    expect(scrambleOf({ scramble_moves: 12 }, 3)).toBe(12);
    expect(scrambleOf({ scramble_moves: 1 }, 3)).toBe(4);
  });
});

describe('board', () => {
  it('solved board has the gap in the last cell', () => {
    expect(solvedBoard(3)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, GAP]);
    expect(isSolved(solvedBoard(3))).toBe(true);
    expect(isSolved(solvedBoard(4))).toBe(true);
    expect(inPlace(solvedBoard(4))).toBe(15);
    expect(correctRatio(solvedBoard(3))).toBe(1);
  });
  it('neighbours and directions respect the edges', () => {
    expect(neighbours(3, 0).sort()).toEqual([1, 3]);
    expect(neighbours(3, 4).sort()).toEqual([1, 3, 5, 7]);
    expect(neighbours(4, 15).sort((a, b) => a - b)).toEqual([11, 14]);
    expect(step(3, 0, 'up')).toBeNull();
    expect(step(3, 0, 'left')).toBeNull();
    expect(step(3, 0, 'right')).toBe(1);
    expect(step(3, 0, 'down')).toBe(3);
    expect(step(3, 8, 'right')).toBeNull();
    expect(step(3, 8, 'down')).toBeNull();
  });
  it('only pieces next to the gap can slide', () => {
    const b = solvedBoard(3);
    expect(movable(b, 3).sort()).toEqual([5, 7]);
    expect(canMove(b, 3, 5)).toBe(true);
    expect(canMove(b, 3, 7)).toBe(true);
    expect(canMove(b, 3, 4)).toBe(false);
    expect(canMove(b, 3, 8)).toBe(false); // the gap itself
    expect(slide(b, 3, 4)).toBe(b);
    expect(slide(b, 3, 7)).toEqual([0, 1, 2, 3, 4, 5, 6, GAP, 7]);
  });
  it('arrow keys pick the piece on the far side of the gap', () => {
    const b = [0, 1, 2, 3, GAP, 5, 6, 7, 4];
    expect(pieceForDir(b, 3, 'left')).toBe(5);
    expect(pieceForDir(b, 3, 'right')).toBe(3);
    expect(pieceForDir(b, 3, 'up')).toBe(7);
    expect(pieceForDir(b, 3, 'down')).toBe(1);
    const corner = solvedBoard(3);
    expect(pieceForDir(corner, 3, 'right')).toBe(7);
    expect(pieceForDir(corner, 3, 'left')).toBeNull();
    expect(pieceForDir(corner, 3, 'up')).toBeNull();
  });
  it('a swipe works only towards the gap', () => {
    const b = solvedBoard(3);
    expect(swipeOk(b, 3, 7, 'right')).toBe(true);
    expect(swipeOk(b, 3, 5, 'down')).toBe(true);
    expect(swipeOk(b, 3, 7, 'left')).toBe(false);
    expect(swipeOk(b, 3, 4, 'right')).toBe(false);
    expect(swipeOk(b, 3, 8, 'left')).toBe(false);
  });
  it('parity test', () => {
    expect(isSolvable(solvedBoard(3), 3)).toBe(true);
    expect(isSolvable(solvedBoard(4), 4)).toBe(true);
    expect(isSolvable([1, 0, 2, 3, 4, 5, 6, 7, GAP], 3)).toBe(false);
    expect(isSolvable([1, 0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, GAP], 4)).toBe(false);
    expect(isSolvable(slide(solvedBoard(4), 4, 11), 4)).toBe(true);
    // the design mock-up has pieces 4/5 swapped: a picture only, not a reachable board
    expect(isSolvable(DESIGN.tiles, 3)).toBe(false);
  });
  it('piece image offsets', () => {
    expect(pieceOffset(3, 0)).toEqual({ left: '0%', top: '0%' });
    expect(pieceOffset(3, 5)).toEqual({ left: '-200%', top: '-100%' });
    expect(pieceOffset(4, 14)).toEqual({ left: '-200%', top: '-300%' });
  });
});

describe('makePuzzle', () => {
  it('is repeatable with the same seed and differs between seeds', () => {
    expect(makePuzzle(3, 7)).toEqual(makePuzzle(3, 7));
    expect(makePuzzle(3, 7).tiles).not.toEqual(makePuzzle(3, 8).tiles);
  });
  for (const n of [3, 4]) {
    it(`${n}×${n}: always solvable, never solved, at most half in place, undo path solves it`, () => {
      for (let seed = 1; seed <= 300; seed++) {
        const pz = makePuzzle(n, seed);
        expect(pz.tiles).toHaveLength(n * n);
        expect([...pz.tiles].sort((a, b) => a - b)).toEqual([...solvedBoard(n)].sort((a, b) => a - b));
        expect(isSolvable(pz.tiles, n)).toBe(true);
        expect(isSolved(pz.tiles)).toBe(false);
        expect(inPlace(pz.tiles) * 2).toBeLessThanOrEqual(n * n - 1);
        expect(pz.solution.length).toBeGreaterThanOrEqual(SCRAMBLE_DEFAULT[n]);
        let p = newPlay(pz);
        for (const c of pz.solution) {
          expect(canMove(p.tiles, n, c)).toBe(true);
          p = tap(p, c);
        }
        expect(isSolved(p.tiles)).toBe(true);
        expect(p.moves).toBe(pz.solution.length);
      }
    });
  }
  it('honours a custom scramble depth', () => {
    expect(makePuzzle(3, 5, 12).solution.length).toBeGreaterThanOrEqual(12);
  });
});

describe('play', () => {
  it('tap counts a move and records the slide', () => {
    const p = newPlay({ n: 3, tiles: [0, 1, 2, 3, 4, GAP, 6, 7, 5] });
    const q = tap(p, 4);
    expect(q.moves).toBe(1);
    expect(q.last).toEqual({ piece: 4, from: 4, to: 5 });
    expect(gapOf(q.tiles)).toBe(4);
    expect(q.tiles).toEqual([0, 1, 2, 3, GAP, 4, 6, 7, 5]);
  });
  it('a tap on a piece that cannot move is not a move', () => {
    const p = newPlay({ n: 3, tiles: [0, 1, 2, 3, 4, 5, 6, GAP, 7] });
    expect(tap(p, 0)).toBe(p);
    expect(tap(p, 7)).toBe(p); // the gap
  });
  it('no more moves once solved', () => {
    const p = tap(newPlay({ n: 3, tiles: [0, 1, 2, 3, 4, 5, 6, GAP, 7] }), 8);
    expect(isSolved(p.tiles)).toBe(true);
    expect(tap(p, 7)).toBe(p);
  });
  it('newPlay copies the board', () => {
    const pz = makePuzzle(3, 1);
    const p = newPlay(pz);
    expect(p.tiles).not.toBe(pz.tiles);
    expect(p.tiles).toEqual(pz.tiles);
  });
});

describe('result → step (shared rule moves_time: par 40 moves on 3×3, 120 on 4×4, 120 s)', () => {
  it('extra has exactly what the shared rule reads', () => {
    const p = tap(newPlay({ n: 3, tiles: [0, 1, 2, 3, 4, 5, 6, GAP, 7] }), 8);
    const raw = result(p, { elapsedMs: 12345, timeUp: false });
    expect(raw).toEqual({
      rawScore: 1,
      finishedLevels: 1,
      durationMs: 12345,
      extra: { solved: 1, moves: 1, seconds: 12.3, correct: 1, grid: 3, time_up: 0 },
    });
  });
  for (const m of ['easy', 'medium', 'hard'] as Mode[]) {
    it(`${m}: solving with the undo path within par → step 10`, () => {
      const n = gridOf(params(m));
      const pz = makePuzzle(n, 4242);
      const p = playAll(newPlay(pz), pz.solution);
      expect(stepOf(result(p, { elapsedMs: 60_000, timeUp: false }), m)).toBe(10);
    });
  }
  it('3×3: over par moves / seconds lose steps, never below 5 when solved', () => {
    const solved = (moves: number) => ({ ...newPlay({ n: 3, tiles: solvedBoard(3) }), moves });
    expect(stepOf(result(solved(40), { elapsedMs: 120_000, timeUp: false }), 'medium')).toBe(10);
    expect(stepOf(result(solved(41), { elapsedMs: 60_000, timeUp: false }), 'medium')).toBe(9);
    expect(stepOf(result(solved(60), { elapsedMs: 60_000, timeUp: false }), 'medium')).toBe(8);
    expect(stepOf(result(solved(40), { elapsedMs: 150_000, timeUp: false }), 'medium')).toBe(8);
    expect(stepOf(result(solved(400), { elapsedMs: 179_000, timeUp: false }), 'medium')).toBe(5);
  });
  it('4×4 uses its own par (120 moves)', () => {
    const solved = (moves: number) => ({ ...newPlay({ n: 4, tiles: solvedBoard(4) }), moves });
    expect(stepOf(result(solved(120), { elapsedMs: 100_000, timeUp: false }), 'hard')).toBe(10);
    expect(stepOf(result(solved(150), { elapsedMs: 100_000, timeUp: false }), 'hard')).toBe(9);
  });
  it('not solved (time up or "ดูผล" early): up to 4 by the share of pieces in place', () => {
    const pz = makePuzzle(3, 99);
    const half = playAll(newPlay(pz), pz.solution.slice(0, 3));
    const raw = result(half, { elapsedMs: 180_000, timeUp: true });
    expect(raw.extra.solved).toBe(0);
    expect(raw.extra.time_up).toBe(1);
    expect(raw.extra.correct).toBeCloseTo(correctRatio(half.tiles), 3);
    expect(stepOf(raw, 'medium')).toBe(Math.floor(correctRatio(half.tiles) * 4));
    expect(stepOf(raw, 'medium')).toBeLessThanOrEqual(4);
    const almost = newPlay({ n: 3, tiles: [0, 1, 2, 3, 4, 5, 6, GAP, 7] });
    expect(stepOf(result(almost, { elapsedMs: 180_000, timeUp: true }), 'medium')).toBe(3); // 7/8 in place
  });
});
