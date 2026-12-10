// Station 6 · เรียงภาพบัว (sliding puzzle): pure rules, no DOM.
// The picture is cut into n×n pieces; the last cell (bottom-right) is the gap. A board is the list of piece numbers
// by cell (row-major), -1 = gap. Solved = piece i in cell i and the gap in the last cell.
// Tap a piece next to the gap (or swipe it / press an arrow key) to slide it into the gap = 1 move.
// The step (0–10) is computed by shared/src/rules/steps/lotuspuzzle.ts from extra { solved, moves, seconds, correct }.
import type { DifficultyParams } from '@bcq/shared';
import { num, rng } from '../_shared/rng';

export const GAP = -1;
export type Board = number[];
export type Dir = 'up' | 'down' | 'left' | 'right';

export interface Puzzle {
  n: number;
  tiles: Board;
  /** cells to tap, in order, to undo the scramble (Game Lab e2e and tests; not shown to the player) */
  solution: number[];
}

export interface Play {
  n: number;
  tiles: Board;
  moves: number;
  /** the last piece that slid (cell it left → cell it reached), for the slide animation */
  last: { piece: number; from: number; to: number } | null;
}

/**
 * Scramble depth (random gap moves, never stepping straight back) per grid size. Not a scoring number:
 * the step formula only uses settings.step_rules.lotuspuzzle (par moves / par seconds).
 * Optional override: settings.difficulty.lotuspuzzle.<mode>.scramble_moves.
 */
export const SCRAMBLE_DEFAULT: Record<number, number> = { 3: 30, 4: 50 };

export const gridOf = (params: DifficultyParams) => Math.max(2, Math.min(6, Math.round(num(params.grid, 3))));
export const scrambleOf = (params: DifficultyParams, n: number) =>
  Math.max(4, Math.round(num(params.scramble_moves, SCRAMBLE_DEFAULT[n] ?? n * n * 3)));
export const showNumbers = (params: DifficultyParams) => params.numbers === true;

export function solvedBoard(n: number): Board {
  return Array.from({ length: n * n }, (_, i) => (i === n * n - 1 ? GAP : i));
}
export const gapOf = (b: Board) => b.indexOf(GAP);
export const pieceCount = (n: number) => n * n - 1;
/** pieces sitting in their own cell */
export const inPlace = (b: Board) => b.reduce((c, v, i) => c + (v === i ? 1 : 0), 0);
export const isSolved = (b: Board) => inPlace(b) === b.length - 1 && b[b.length - 1] === GAP;
/** share of pieces in place, 0..1 (extra.correct) */
export const correctRatio = (b: Board) => (b.length > 1 ? inPlace(b) / (b.length - 1) : 0);

/** cells next to i (up, down, left, right) */
export function neighbours(n: number, i: number): number[] {
  const r = Math.floor(i / n), c = i % n;
  const out: number[] = [];
  if (r > 0) out.push(i - n);
  if (r < n - 1) out.push(i + n);
  if (c > 0) out.push(i - 1);
  if (c < n - 1) out.push(i + 1);
  return out;
}
export const canMove = (b: Board, n: number, i: number) => b[i] !== GAP && neighbours(n, i).includes(gapOf(b));
export const movable = (b: Board, n: number) => neighbours(n, gapOf(b));

/** the cell next to i in direction d, or null at the edge */
export function step(n: number, i: number, d: Dir): number | null {
  const r = Math.floor(i / n), c = i % n;
  if (d === 'up') return r > 0 ? i - n : null;
  if (d === 'down') return r < n - 1 ? i + n : null;
  if (d === 'left') return c > 0 ? i - 1 : null;
  return c < n - 1 ? i + 1 : null;
}
const OPP: Record<Dir, Dir> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** Arrow key: the piece that would slide in direction d into the gap (it sits on the opposite side of the gap). */
export const pieceForDir = (b: Board, n: number, d: Dir) => step(n, gapOf(b), OPP[d]);

/** Swipe on piece i in direction d: legal only when the gap is the next cell that way. */
export const swipeOk = (b: Board, n: number, i: number, d: Dir) => b[i] !== GAP && step(n, i, d) === gapOf(b);

/** Slide piece in cell i into the gap. Returns the same board when the move is not allowed. */
export function slide(b: Board, n: number, i: number): Board {
  if (!canMove(b, n, i)) return b;
  const g = gapOf(b);
  const out = b.slice();
  out[g] = out[i];
  out[i] = GAP;
  return out;
}

/** Standard parity test: is this board reachable from the solved board? */
export function isSolvable(b: Board, n: number): boolean {
  const seq = b.filter((v) => v !== GAP);
  let inv = 0;
  for (let i = 0; i < seq.length; i++) for (let j = i + 1; j < seq.length; j++) if (seq[i] > seq[j]) inv++;
  if (n % 2 === 1) return inv % 2 === 0;
  const gapRowFromBottom = n - Math.floor(gapOf(b) / n); // 1 = bottom row
  return (inv + gapRowFromBottom) % 2 === 1;
}

/**
 * Scramble the solved picture with `moves` random gap moves (seeded), never undoing the previous move, so every
 * puzzle is solvable. Keeps walking while the picture is still solved or more than half the pieces are in place.
 */
export function makePuzzle(n: number, seed: number, moves = SCRAMBLE_DEFAULT[n] ?? n * n * 3): Puzzle {
  const r = rng(seed);
  let tiles = solvedBoard(n);
  const gaps: number[] = [gapOf(tiles)]; // gap position after each scramble move
  let prev = -1;
  const limit = moves + 200;
  for (let k = 0; k < limit; k++) {
    if (k >= moves && !isSolved(tiles) && inPlace(tiles) * 2 <= pieceCount(n)) break;
    const g = gapOf(tiles);
    const opts = neighbours(n, g).filter((c) => c !== prev);
    const pick = opts[Math.floor(r() * opts.length)];
    tiles = slide(tiles, n, pick);
    prev = g;
    gaps.push(pick);
  }
  // undo: tap the cells the gap came from, newest first
  const solution = gaps.slice(0, -1).reverse();
  return { n, tiles, solution };
}

export function newPlay(puzzle: { n: number; tiles: Board }, moves = 0): Play {
  return { n: puzzle.n, tiles: puzzle.tiles.slice(), moves, last: null };
}

/** Tap cell i: slide it if it is next to the gap (+1 move); otherwise nothing changes (same object). */
export function tap(p: Play, i: number): Play {
  if (isSolved(p.tiles) || !canMove(p.tiles, p.n, i)) return p;
  const to = gapOf(p.tiles);
  return { ...p, tiles: slide(p.tiles, p.n, i), moves: p.moves + 1, last: { piece: p.tiles[i], from: i, to } };
}

/** Raw result for onEnd. extra matches shared/src/rules/steps/lotuspuzzle.ts. */
export function result(p: Play, opts: { elapsedMs: number; timeUp: boolean }) {
  const solved = isSolved(p.tiles);
  const seconds = Math.round(opts.elapsedMs / 100) / 10;
  return {
    rawScore: solved ? 1 : 0,
    finishedLevels: solved ? 1 : 0,
    durationMs: Math.round(opts.elapsedMs),
    extra: {
      solved: solved ? 1 : 0,
      moves: p.moves,
      seconds,
      correct: Math.round(correctRatio(p.tiles) * 1000) / 1000,
      grid: p.n,
      time_up: opts.timeUp ? 1 : 0,
    },
  };
}

/** Background-image offset of piece v in an n×n picture (CSS left/top of an image n× the tile size). */
export function pieceOffset(n: number, v: number): { left: string; top: string } {
  return { left: `${-(v % n) * 100}%`, top: `${-Math.floor(v / n) * 100}%` };
}

/** The design screenshot (G6LotusPuzzle): 3×3, piece 7 sliding into place from the right, 24 moves, 1:48 left. */
export const DESIGN = {
  n: 3,
  tiles: [0, 1, 2, 3, 5, 4, 6, GAP, 7] as Board,
  moves: 24,
  secondsLeft: 108,
  moving: 8,
};
