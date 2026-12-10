// Station 7 · rootmaze (รากหาน้ำ): pure rules (no DOM). Coordinates are the design's SVG viewBox (364 × 560).
// Five rows of rocks, each with one gap; the root starts under the cactus and must reach the water below the
// last row. The player drags the root tip: touching a rock or a wall, or lifting the finger, costs a heart and
// the root shrinks back to the last gap it passed (checkpoint). Hearts carry over between levels.
import type { DifficultyParams } from '@bcq/shared';
import { num, randInt, rng, shuffle } from '../_shared/rng';

export interface Pt {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface RockRow {
  y: number;
  gapL: number;
  gapR: number;
}
/** A pebble sliding left/right along the top or bottom half of a corridor (hard: moving_obstacles). */
export interface Mover {
  corridor: number;
  band: 'top' | 'bottom';
  y: number;
  w: number;
  h: number;
  lo: number;
  hi: number;
  periodMs: number;
  phase: number;
}
export interface Maze {
  rows: RockRow[];
  /** drawn rocks: 'row' = the rows (collision = row segments), 'small' = loose rocks in corridors */
  rocks: (Rect & { kind: 'row' | 'small' })[];
  movers: Mover[];
  start: Pt;
}

export const VB_W = 364;
export const VB_H = 560;
export const ROW_Y = [124, 204, 284, 364, 444];
export const ROW_H = 34;
export const ROCK_L = 18; // drawn rocks span 18..348 as in the design
export const ROCK_R = 348;
export const TIP_R = 4;
/** the tip centre must stay inside these walls (left/right sand, the surface above the start) */
export const WALL = { l: 12, r: 352, top: 88 };
export const GOAL_Y = 505;
export const START: Pt = { x: 182, y: 100 };
/** how far from the root tip a finger may land to pick it up */
export const GRAB_R = 36;
const GAP_SLACK = 3; // rocks are round: the gap is a little wider than the drawn rocks
const STEP = 3; // max sampling distance along a drag

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

function circleHitsRect(p: Pt, r: number, x0: number, y0: number, x1: number, y1: number) {
  if (x1 <= x0 || y1 <= y0) return false;
  const cx = clamp(p.x, x0, x1), cy = clamp(p.y, y0, y1);
  return (p.x - cx) ** 2 + (p.y - cy) ** 2 < r * r;
}

/** Left edge of a mover at game time t (ms). */
export function moverX(m: Mover, t: number): number {
  return m.lo + ((m.hi - m.lo) * (1 - Math.cos((2 * Math.PI * t) / m.periodMs + m.phase))) / 2;
}
/** Collision box of a mover at time t (the drawn pebble minus its round edges). */
export function moverBox(m: Mover, t: number): Rect {
  return { x: moverX(m, t) + 3, y: m.y + 3, w: m.w - 6, h: m.h - 6 };
}

export type Hit = 'wall' | 'rock';

/** What the root tip at p touches at game time t (ms), if anything. */
export function hitAt(maze: Maze, p: Pt, t = 0): Hit | null {
  if (p.x < WALL.l || p.x > WALL.r || p.y < WALL.top) return 'wall';
  for (const row of maze.rows) {
    const y0 = row.y + 3, y1 = row.y + ROW_H - 3;
    if (row.gapL > ROCK_L && circleHitsRect(p, TIP_R, -100, y0, row.gapL - GAP_SLACK, y1)) return 'rock';
    if (row.gapR < ROCK_R && circleHitsRect(p, TIP_R, row.gapR + GAP_SLACK, y0, VB_W + 100, y1)) return 'rock';
  }
  for (const r of maze.rocks) if (r.kind === 'small' && circleHitsRect(p, TIP_R, r.x + 4, r.y + 3, r.x + r.w - 4, r.y + r.h - 3)) return 'rock';
  for (const m of maze.movers) {
    const b = moverBox(m, t);
    if (circleHitsRect(p, TIP_R, b.x, b.y, b.x + b.w, b.y + b.h)) return 'rock';
  }
  return null;
}

export const reachedWater = (p: Pt) => p.y >= GOAL_Y;

/** Index of the rock row whose gap contains p (well inside, not at its upper edge), or -1. */
export function gapIndex(maze: Maze, p: Pt): number {
  return maze.rows.findIndex((r) => p.x >= r.gapL && p.x <= r.gapR && p.y >= r.y + 8 && p.y <= r.y + ROW_H);
}

/** Rocks drawn along a row segment [a, b]: overlapping by 6 px like the design (e.g. 18..164 → 4 rocks of 41). */
export function rowRocks(a: number, b: number, y: number): Rect[] {
  const len = b - a;
  const n = Math.round((len - 6) / 34);
  if (n < 1) return [];
  const s = (len - 6) / n;
  return Array.from({ length: n }, (_, i) => ({ x: Math.round(a + i * s), y, w: Math.round(s + 6), h: ROW_H }));
}

const corridorTop = (c: number) => ROW_Y[c] + ROW_H;
/** y of the line a root should follow through corridor c (below row c): its free half when a pebble moves there. */
export function corridorLine(maze: Maze, c: number): number {
  const m = maze.movers.find((v) => v.corridor === c);
  if (!m) return ROW_Y[c] + 57;
  return m.band === 'top' ? ROW_Y[c] + 69 : ROW_Y[c] + 45;
}

export const gapCenter = (r: RockRow) => (r.gapL + r.gapR) / 2;

/** One safe route (start → each gap → water): the easy-mode guide line, hints and tests. */
export function solution(maze: Maze): Pt[] {
  const pts: Pt[] = [{ ...maze.start }];
  let y = maze.start.y;
  maze.rows.forEach((row, k) => {
    const g = gapCenter(row);
    pts.push({ x: g, y });
    y = k < maze.rows.length - 1 ? corridorLine(maze, k) : GOAL_Y + 7;
    pts.push({ x: g, y });
  });
  // drop zero-length legs
  return pts.filter((p, i) => i === 0 || dist(p, pts[i - 1]) > 0);
}

export interface LevelSpec {
  gapMin: number;
  smallRocks: number;
  movers: number;
}
/** Level k (0-based) gets narrower gaps and more loose rocks; hard (moving_obstacles) adds sliding pebbles. */
export function levelSpec(params: DifficultyParams, k: number): LevelSpec {
  const i = clamp(k, 0, 2);
  return { gapMin: [62, 54, 46][i], smallRocks: [1, 2, 3][i], movers: params.moving_obstacles ? [1, 2, 3][i] : 0 };
}

export function makeMaze(params: DifficultyParams, k: number, seed: number): Maze {
  const r = rng(seed);
  const spec = levelSpec(params, k);
  const rows: RockRow[] = [];
  let prev = START.x;
  ROW_Y.forEach((y, i) => {
    const w = spec.gapMin + randInt(r, 0, 14);
    let gapL = 0;
    for (let tries = 0; tries < 60; tries++) {
      gapL = randInt(r, ROCK_L, ROCK_R - w);
      // force a sideways walk between rows (the first gap may sit anywhere)
      if (i === 0 || Math.abs(gapL + w / 2 - prev) >= 110) break;
    }
    if (i > 0 && Math.abs(gapL + w / 2 - prev) < 110) gapL = prev < VB_W / 2 ? ROCK_R - w : ROCK_L;
    let gapR = gapL + w;
    // no thin slivers of rock next to the frame
    if (gapL - ROCK_L < 36) gapL = ROCK_L;
    if (ROCK_R - gapR < 36) gapR = ROCK_R;
    rows.push({ y, gapL, gapR });
    prev = (gapL + gapR) / 2;
  });
  const rocks: Maze['rocks'] = [];
  for (const row of rows) {
    for (const rc of rowRocks(ROCK_L, row.gapL, row.y)) rocks.push({ ...rc, kind: 'row' });
    for (const rc of rowRocks(row.gapR, ROCK_R, row.y)) rocks.push({ ...rc, kind: 'row' });
  }
  const corridors = shuffle(r, [0, 1, 2, 3]);
  const movers: Mover[] = corridors.slice(0, spec.movers).map((c) => {
    const band: Mover['band'] = r() < 0.5 ? 'top' : 'bottom';
    const g = gapCenter(rows[band === 'top' ? c : c + 1]);
    const w = 30, h = 22;
    const lo = clamp(Math.round(g - 70 - w / 2), ROCK_L, ROCK_R - w);
    const hi = clamp(Math.round(g + 70 - w / 2), ROCK_L, ROCK_R - w);
    return {
      corridor: c,
      band,
      y: band === 'top' ? corridorTop(c) + 2 : ROW_Y[c + 1] - 2 - h,
      w,
      h,
      lo,
      hi,
      periodMs: randInt(r, 2600, 3600),
      phase: r() * 2 * Math.PI,
    };
  });
  // loose rocks sit in the dead ends of corridors without pebbles, away from the route between the two gaps
  let small = spec.smallRocks;
  for (const c of corridors.slice(spec.movers)) {
    if (small <= 0) break;
    const a = Math.min(gapCenter(rows[c]), gapCenter(rows[c + 1])) - 40;
    const b = Math.max(gapCenter(rows[c]), gapCenter(rows[c + 1])) + 40;
    const room: [number, number][] = [
      [ROCK_L, a - 32],
      [b, ROCK_R - 32],
    ].filter(([lo, hi]) => hi >= lo) as [number, number][];
    if (!room.length) continue;
    const [lo, hi] = room[randInt(r, 0, room.length - 1)];
    rocks.push({ x: randInt(r, lo, hi), y: corridorTop(c) + 4, w: 32, h: 28, kind: 'small' });
    small--;
  }
  return { rows, rocks, movers, start: { ...START } };
}

/** The level shown in the design screenshot (G7RootMaze: level 2/3, rocks exactly as drawn there). */
export function designMaze(): Maze {
  const R = (x: number, y: number, w: number) => ({ x, y, w, h: 34, kind: 'row' as const });
  const S = (x: number, y: number) => ({ x, y, w: 32, h: 28, kind: 'small' as const });
  return {
    rows: [
      { y: 124, gapL: 164, gapR: 208 },
      { y: 204, gapL: 18, gapR: 78 },
      { y: 284, gapL: 224, gapR: 268 },
      { y: 364, gapL: 18, gapR: 118 },
      { y: 444, gapL: 174, gapR: 348 },
    ],
    rocks: [
      R(18, 124, 41), R(53, 124, 41), R(88, 124, 41), R(123, 124, 41), R(208, 124, 40), R(242, 124, 40), R(275, 124, 40), R(308, 124, 40),
      R(78, 204, 39), R(111, 204, 39), R(144, 204, 39), R(177, 204, 39), R(210, 204, 39), R(243, 204, 39), R(276, 204, 39), R(309, 204, 39),
      R(18, 284, 39), R(51, 284, 39), R(85, 284, 39), R(118, 284, 39), R(151, 284, 39), R(185, 284, 39), R(268, 284, 43), R(305, 284, 43),
      R(118, 364, 38), R(150, 364, 38), R(182, 364, 38), R(214, 364, 38), R(246, 364, 38), R(278, 364, 38), R(310, 364, 38),
      R(18, 444, 44), R(56, 444, 44), R(93, 444, 44), R(130, 444, 44),
      S(284, 161), S(284, 406), S(304, 242),
    ],
    movers: [],
    start: { ...START },
  };
}
/** The root drawn in the design: M182 100 V176 H50 V256 H240 V336 H90 V416 H182 V512 */
export const DESIGN_TRAIL: Pt[] = [
  [182, 100], [182, 176], [50, 176], [50, 256], [240, 256], [240, 336], [90, 336], [90, 416], [182, 416], [182, 512],
].map(([x, y]) => ({ x, y }));
/** the "-1 ♥" mark in the design (circle centre at left 70 + 23, top 262 + 23 of the frame) */
export const DESIGN_MISS: Pt = { x: 93, y: 228 };

// ------------------------------------------------------------------ play state

export type MissKind = 'rock' | 'wall' | 'lift';
export interface Play {
  level: number; // 0-based
  levels: number;
  hearts: number;
  maxHearts: number;
  /** the root, from the start to the tip */
  trail: Pt[];
  /** trail index the root shrinks back to after a miss, and the row of the gap it is in (-1 = start) */
  cp: number;
  cpRow: number;
  dragging: boolean;
  /** tip − finger, kept while dragging so the tip does not jump to the finger */
  offset: Pt;
  status: 'play' | 'cleared' | 'won' | 'over';
  finished: number;
  misses: number;
  hits: number;
  lifts: number;
  lastMiss: { p: Pt; kind: MissKind } | null;
}

export function newPlay(params: DifficultyParams, maze: Maze): Play {
  return {
    level: 0,
    levels: Math.max(1, num(params.levels, 3)),
    hearts: Math.max(1, num(params.hearts, 3)),
    maxHearts: Math.max(1, num(params.hearts, 3)),
    trail: [{ ...maze.start }],
    cp: 0,
    cpRow: -1,
    dragging: false,
    offset: { x: 0, y: 0 },
    status: 'play',
    finished: 0,
    misses: 0,
    hits: 0,
    lifts: 0,
    lastMiss: null,
  };
}

export const tipOf = (s: Play) => s.trail[s.trail.length - 1];

/** Finger down at p: picks up the root if it lands near the tip. */
export function grab(s: Play, p: Pt): Play {
  if (s.status !== 'play' || s.dragging) return s;
  const tip = tipOf(s);
  if (dist(p, tip) > GRAB_R) return s;
  return { ...s, dragging: true, offset: { x: tip.x - p.x, y: tip.y - p.y } };
}

function miss(s: Play, kind: MissKind, p: Pt): Play {
  const hearts = s.hearts - 1;
  return {
    ...s,
    hearts,
    trail: s.trail.slice(0, s.cp + 1),
    dragging: false,
    status: hearts <= 0 ? 'over' : 'play',
    misses: s.misses + 1,
    hits: s.hits + (kind === 'lift' ? 0 : 1),
    lifts: s.lifts + (kind === 'lift' ? 1 : 0),
    lastMiss: { p: { ...p }, kind },
  };
}

/** Finger moved to p (game time t): the tip follows, checked every few px along the way. */
export function drag(s: Play, maze: Maze, p: Pt, t = 0): Play {
  if (s.status !== 'play' || !s.dragging) return s;
  const target = { x: p.x + s.offset.x, y: p.y + s.offset.y };
  const from = tipOf(s);
  const d = dist(from, target);
  if (d === 0) return s;
  const n = Math.ceil(d / STEP);
  const trail = s.trail.slice();
  let { cp, cpRow } = s;
  let last = from;
  for (let i = 1; i <= n; i++) {
    const q = { x: from.x + ((target.x - from.x) * i) / n, y: from.y + ((target.y - from.y) * i) / n };
    const hit = hitAt(maze, q, t);
    if (hit) return miss({ ...s, trail, cp, cpRow }, hit, q);
    if (dist(q, last) >= 2 || i === n) {
      trail.push(q);
      last = q;
    }
    const g = gapIndex(maze, q);
    if (g > cpRow) {
      if (trail[trail.length - 1] !== q) trail.push(q);
      last = q;
      cp = trail.length - 1;
      cpRow = g;
    }
    if (reachedWater(q)) {
      const finished = s.level + 1;
      return { ...s, trail, cp, cpRow, dragging: false, finished, status: finished >= s.levels ? 'won' : 'cleared' };
    }
  }
  return { ...s, trail, cp, cpRow };
}

/** Called every frame while playing: a sliding pebble may run into a tip that the finger holds still. */
export function tick(s: Play, maze: Maze, t: number): Play {
  if (s.status !== 'play' || !s.dragging || !maze.movers.length) return s;
  const tip = tipOf(s);
  for (const m of maze.movers) {
    const b = moverBox(m, t);
    if (circleHitsRect(tip, TIP_R, b.x, b.y, b.x + b.w, b.y + b.h)) return miss(s, 'rock', tip);
  }
  return s;
}

/** Finger lifted (or the pointer was cancelled) while holding the root. */
export function release(s: Play): Play {
  if (s.status !== 'play' || !s.dragging) return s;
  return miss(s, 'lift', tipOf(s));
}

/** Drop the drag without a penalty (game paused). */
export const cancelDrag = (s: Play): Play => (s.dragging ? { ...s, dragging: false } : s);

/** After "level clear": the next maze starts with a fresh root; hearts carry over. */
export function nextLevel(s: Play, maze: Maze): Play {
  if (s.status !== 'cleared') return s;
  return { ...s, level: s.level + 1, trail: [{ ...maze.start }], cp: 0, cpRow: -1, dragging: false, status: 'play', lastMiss: null };
}

/** SVG path of the root. */
export const trailPath = (trail: Pt[]) =>
  trail.map((p, i) => `${i ? 'L' : 'M'}${Math.round(p.x * 10) / 10} ${Math.round(p.y * 10) / 10}`).join(' ');

/**
 * Raw values for the step rule `levels_hearts_time` (shared/src/rules/steps/rootmaze.ts):
 * finishedLevels = levels that reached the water, livesLeft = hearts, extra.timeLeft = seconds left.
 */
export function result(s: Play, opts: { elapsedMs: number; seconds: number; timeUp: boolean }) {
  const timeLeft = opts.timeUp ? 0 : Math.max(0, Math.round((opts.seconds - opts.elapsedMs / 1000) * 10) / 10);
  return {
    rawScore: s.finished,
    finishedLevels: s.finished,
    livesLeft: Math.max(0, s.hearts),
    durationMs: Math.round(opts.elapsedMs),
    extra: { levels: s.levels, timeLeft, time_up: opts.timeUp ? 1 : 0, misses: s.misses, hits: s.hits, lifts: s.lifts },
  };
}
