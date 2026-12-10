// Station 5 · pipes: pure rules (no DOM). Water enters the top of the grid above the source column
// and must reach the bottom of the sink column. Tap = rotate a tile 90° clockwise.
import { num, rng, randInt } from '../_shared/rng';
import type { DifficultyParams } from '@bcq/shared';

export const N = 1, E = 2, S = 4, W = 8;
export type Kind = 'straight' | 'corner';
export interface Tile {
  kind: Kind;
  rot: 0 | 90 | 180 | 270;
}
export interface Puzzle {
  n: number;
  src: number; // column where water enters (from the top)
  dst: number; // column where water must leave (at the bottom)
  tiles: Tile[]; // row-major n*n
  /** indices of the solution path (top → bottom) and their solved rotations, for hints */
  path: { i: number; rot: Tile['rot'] }[];
}

const BASE: Record<Kind, number> = { straight: N | S, corner: N | E };
const rotBits = (b: number) => ((b << 1) | (b >> 3)) & 15;

export function openings(t: Tile): number {
  let b = BASE[t.kind];
  for (let r = 0; r < t.rot; r += 90) b = rotBits(b);
  return b;
}
export const rotate = (t: Tile): Tile => ({ ...t, rot: ((t.rot + 90) % 360) as Tile['rot'] });

const OPP: Record<number, number> = { [N]: S, [S]: N, [E]: W, [W]: E };
const STEP: Record<number, [number, number]> = { [N]: [-1, 0], [S]: [1, 0], [E]: [0, 1], [W]: [0, -1] };

export const srcCol = (n: number) => Math.floor((n - 1) / 2);
export const dstCol = (n: number) => Math.ceil((n - 1) / 2);

/** Tiles that hold water, and whether the water reaches the sink. */
export function flow(p: Puzzle): { wet: Set<number>; solved: boolean } {
  const wet = new Set<number>();
  const start = p.src;
  if (!(openings(p.tiles[start]) & N)) return { wet, solved: false };
  const q = [start];
  wet.add(start);
  let solved = false;
  while (q.length) {
    const i = q.shift()!;
    const r = Math.floor(i / p.n), c = i % p.n;
    const o = openings(p.tiles[i]);
    if (r === p.n - 1 && c === p.dst && o & S) solved = true;
    for (const d of [N, E, S, W]) {
      if (!(o & d)) continue;
      const [dr, dc] = STEP[d];
      const nr = r + dr, nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= p.n || nc >= p.n) continue;
      const j = nr * p.n + nc;
      if (wet.has(j) || !(openings(p.tiles[j]) & OPP[d])) continue;
      wet.add(j);
      q.push(j);
    }
  }
  return { wet, solved };
}

/** Which tile kind + rotation connects the two openings a and b. */
function tileFor(a: number, b: number): Tile {
  const want = a | b;
  for (const kind of ['straight', 'corner'] as Kind[])
    for (const rot of [0, 90, 180, 270] as Tile['rot'][]) if (openings({ kind, rot }) === want) return { kind, rot };
  throw new Error('no tile');
}

/** Random self-avoiding walk from the source cell to the sink cell (depth-first, random order). */
function randomPath(n: number, src: number, dst: number, r: () => number): number[] {
  const goal = (n - 1) * n + dst;
  const seen = new Set<number>();
  const out: number[] = [];
  const dfs = (i: number): boolean => {
    seen.add(i);
    out.push(i);
    if (i === goal) return true;
    const rr = Math.floor(i / n), cc = i % n;
    // prefer down and sideways moves a little so paths wander but finish
    const dirs = [S, E, W, N].sort(() => r() - 0.5);
    for (const d of dirs) {
      const [dr, dc] = STEP[d];
      const nr = rr + dr, nc = cc + dc;
      if (nr < 0 || nc < 0 || nr >= n || nc >= n) continue;
      const j = nr * n + nc;
      if (seen.has(j)) continue;
      if (dfs(j)) return true;
    }
    out.pop();
    return false;
  };
  dfs(src);
  return out;
}

export function makePuzzle(n: number, seed: number): Puzzle {
  const r = rng(seed);
  const src = srcCol(n), dst = dstCol(n);
  let cells = randomPath(n, src, dst, r);
  // keep paths of a reasonable length: retry a few times for a longer one
  for (let k = 0; k < 6 && cells.length < n + 2; k++) cells = randomPath(n, src, dst, r);
  const tiles: Tile[] = Array.from({ length: n * n }, () => ({
    kind: r() < 0.5 ? 'straight' : 'corner',
    rot: ([0, 90, 180, 270] as const)[randInt(r, 0, 3)],
  }));
  const path: Puzzle['path'] = [];
  cells.forEach((i, k) => {
    const dirTo = (a: number, b: number) => {
      const dr = Math.floor(b / n) - Math.floor(a / n), dc = (b % n) - (a % n);
      return dr === 1 ? S : dr === -1 ? N : dc === 1 ? E : W;
    };
    const inDir = k === 0 ? N : OPP[dirTo(cells[k - 1], i)];
    const outDir = k === cells.length - 1 ? S : dirTo(i, cells[k + 1]);
    const t = tileFor(inDir, outDir);
    path.push({ i, rot: t.rot });
    // scramble: 1–3 quarter turns, so the solved rotation is never the starting one (straight: odd turns)
    const turns = t.kind === 'straight' ? 1 : randInt(r, 1, 3);
    let s = t;
    for (let q = 0; q < turns; q++) s = rotate(s);
    tiles[i] = s;
  });
  const p = { n, src, dst, tiles, path };
  return flow(p).solved ? makePuzzle(n, seed + 7919) : p;
}

/** Grid size for level k (0-based) between grid_from and grid_to (settings.difficulty.pipes). */
export function gridForLevel(params: DifficultyParams, k: number): number {
  const levels = num(params.levels, 5);
  const a = num(params.grid_from, 3), b = num(params.grid_to, a);
  if (levels <= 1) return a;
  return Math.round(a + ((b - a) * k) / (levels - 1));
}

/** Hint: first tile of the solution path that is not yet in its solved orientation. */
export function hintTile(p: Puzzle): number | null {
  for (const s of p.path) {
    const t = p.tiles[s.i];
    if (openings(t) !== openings({ kind: t.kind, rot: s.rot })) return s.i;
  }
  return null;
}

export function tap(p: Puzzle, i: number): Puzzle {
  const tiles = p.tiles.slice();
  tiles[i] = rotate(tiles[i]);
  return { ...p, tiles };
}

/** The exact level shown in the design screenshot (G5Pipes: level 3/5, 4×4, 0:38). */
export function designPuzzle(): { puzzle: Puzzle; hint: number } {
  const D: [Kind, Tile['rot']][] = [
    ['corner', 90], ['straight', 0], ['corner', 180], ['straight', 90],
    ['straight', 90], ['corner', 0], ['corner', 180], ['corner', 270],
    ['corner', 270], ['straight', 90], ['straight', 0], ['straight', 0],
    ['corner', 0], ['straight', 0], ['straight', 90], ['corner', 90],
  ];
  const tiles = D.map(([kind, rot]) => ({ kind, rot }));
  const path = [1, 5, 6, 10, 14].map((i) => ({ i, rot: i === 14 ? 0 : tiles[i].rot }) as Puzzle['path'][number]);
  return { puzzle: { n: 4, src: 1, dst: 2, tiles, path }, hint: 14 };
}
