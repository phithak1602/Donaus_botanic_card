import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, scorePlay } from '@bcq/shared';
import {
  DESIGN_TRAIL,
  GOAL_Y,
  GRAB_R,
  ROW_Y,
  START,
  cancelDrag,
  corridorLine,
  designMaze,
  drag,
  gapIndex,
  grab,
  hitAt,
  levelSpec,
  makeMaze,
  moverBox,
  moverX,
  newPlay,
  nextLevel,
  release,
  result,
  rowRocks,
  solution,
  tick,
  tipOf,
  trailPath,
  type Maze,
  type Play,
  type Pt,
} from './logic';

const P = DEFAULT_SETTINGS.difficulty.rootmaze;
const still = (m: Maze): Maze => ({ ...m, movers: [] });

/** Walk a polyline in small steps (like a finger); returns the state after the last point. */
function walk(s: Play, maze: Maze, pts: Pt[], t = 0, step = 5): Play {
  let cur = s;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
    for (let k = 1; k <= n; k++) {
      cur = drag(cur, maze, { x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n }, t);
      if (!cur.dragging) return cur;
    }
  }
  return cur;
}

describe('rootmaze · maze generation', () => {
  it('draws row rocks like the design (6 px overlap)', () => {
    expect(rowRocks(18, 164, 124).map((r) => [r.x, r.w])).toEqual([[18, 41], [53, 41], [88, 41], [123, 41]]);
    expect(rowRocks(78, 348, 204)).toHaveLength(8);
    expect(rowRocks(118, 348, 364).map((r) => r.x)).toEqual([118, 150, 182, 214, 246, 278, 310]);
    expect(rowRocks(348, 348, 0)).toEqual([]);
  });

  it('is repeatable for a seed and differs between seeds', () => {
    expect(makeMaze(P.medium, 0, 7)).toEqual(makeMaze(P.medium, 0, 7));
    expect(makeMaze(P.medium, 0, 7)).not.toEqual(makeMaze(P.medium, 0, 8));
  });

  it.each(['easy', 'medium', 'hard'] as const)('%s: every level has 5 rows with one usable gap and a safe route', (mode) => {
    for (let seed = 1; seed <= 60; seed++)
      for (let k = 0; k < 3; k++) {
        const m = makeMaze(P[mode], k, seed);
        expect(m.rows.map((r) => r.y)).toEqual(ROW_Y);
        for (const r of m.rows) {
          expect(r.gapR - r.gapL).toBeGreaterThanOrEqual(levelSpec(P[mode], k).gapMin);
          expect(r.gapL).toBeGreaterThanOrEqual(18);
          expect(r.gapR).toBeLessThanOrEqual(348);
        }
        // consecutive gaps are apart, so the root has to walk sideways
        for (let i = 1; i < m.rows.length; i++) {
          const a = (m.rows[i].gapL + m.rows[i].gapR) / 2, b = (m.rows[i - 1].gapL + m.rows[i - 1].gapR) / 2;
          expect(Math.abs(a - b)).toBeGreaterThanOrEqual(60);
        }
        const route = solution(m);
        expect(route[0]).toEqual(START);
        expect(route[route.length - 1].y).toBeGreaterThanOrEqual(GOAL_Y);
        // without the sliding pebbles the route is clear everywhere
        const s = walk(grab(newPlay(P[mode], m), START), still(m), route);
        expect(s.status === 'cleared' || s.status === 'won').toBe(true);
        expect(s.misses).toBe(0);
      }
  });

  it('easy and medium have no moving pebbles; hard adds 1, 2, 3', () => {
    expect(makeMaze(P.easy, 2, 3).movers).toHaveLength(0);
    expect(makeMaze(P.medium, 2, 3).movers).toHaveLength(0);
    expect([0, 1, 2].map((k) => makeMaze(P.hard, k, 3).movers.length)).toEqual([1, 2, 3]);
  });

  it('later levels are harder: narrower gaps, more loose rocks', () => {
    expect([0, 1, 2].map((k) => levelSpec(P.medium, k).gapMin)).toEqual([62, 54, 46]);
    expect([0, 1, 2].map((k) => levelSpec(P.medium, k).smallRocks)).toEqual([1, 2, 3]);
  });

  it('a corridor with a pebble keeps a free half: the route line never touches it', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const m = makeMaze(P.hard, 2, seed);
      for (const mv of m.movers) {
        const y = corridorLine(m, mv.corridor);
        for (let t = 0; t < mv.periodMs; t += 50) {
          const b = moverBox(mv, t);
          expect(y + 4 <= b.y || y - 4 >= b.y + b.h).toBe(true);
        }
        // and it sweeps across the gap the root has to pass
        const gap = m.rows[mv.band === 'top' ? mv.corridor : mv.corridor + 1];
        const g = (gap.gapL + gap.gapR) / 2;
        expect(mv.lo).toBeLessThanOrEqual(g);
        expect(mv.hi + mv.w).toBeGreaterThanOrEqual(g);
      }
    }
  });

  it('pebbles slide between lo and hi', () => {
    const mv = makeMaze(P.hard, 0, 1).movers[0];
    for (let t = 0; t < 10000; t += 37) {
      const x = moverX(mv, t);
      expect(x).toBeGreaterThanOrEqual(mv.lo - 1e-9);
      expect(x).toBeLessThanOrEqual(mv.hi + 1e-9);
    }
  });
});

describe('rootmaze · collisions', () => {
  const m = designMaze();
  it('walls: sides and the surface', () => {
    expect(hitAt(m, { x: 5, y: 300 })).toBe('wall');
    expect(hitAt(m, { x: 360, y: 300 })).toBe('wall');
    expect(hitAt(m, { x: 182, y: 80 })).toBe('wall');
    expect(hitAt(m, START)).toBeNull();
  });
  it('rocks of a row, but not its gap', () => {
    expect(hitAt(m, { x: 100, y: 140 })).toBe('rock');
    expect(hitAt(m, { x: 186, y: 140 })).toBeNull();
    expect(hitAt(m, { x: 15, y: 140 })).toBe('rock'); // the row reaches the wall
    expect(hitAt(m, { x: 30, y: 220 })).toBeNull(); // gap at the left edge
    expect(hitAt(m, { x: 340, y: 460 })).toBeNull(); // gap at the right edge
  });
  it('loose rocks', () => {
    expect(hitAt(m, { x: 300, y: 175 })).toBe('rock');
    expect(hitAt(m, { x: 250, y: 175 })).toBeNull();
  });
  it('gapIndex: inside a gap, not at its top edge', () => {
    expect(gapIndex(m, { x: 186, y: 140 })).toBe(0);
    expect(gapIndex(m, { x: 186, y: 126 })).toBe(-1);
    expect(gapIndex(m, { x: 100, y: 140 })).toBe(-1);
  });
  it('the design root is a safe route to the water', () => {
    const s = walk(grab(newPlay(P.medium, m), START), m, DESIGN_TRAIL);
    expect(s.status).toBe('cleared');
    expect(s.misses).toBe(0);
  });
});

describe('rootmaze · play', () => {
  const m = designMaze();
  const fresh = () => newPlay(P.medium, m);

  it('starts with the settings hearts and levels', () => {
    expect(newPlay(P.easy, m)).toMatchObject({ hearts: 5, maxHearts: 5, levels: 3, level: 0 });
    expect(fresh()).toMatchObject({ hearts: 3, levels: 3, trail: [START], status: 'play' });
  });

  it('grabs only near the root tip, and the tip follows without jumping', () => {
    expect(grab(fresh(), { x: 182 + GRAB_R + 1, y: 100 }).dragging).toBe(false);
    const s = grab(fresh(), { x: 190, y: 110 });
    expect(s.dragging).toBe(true);
    const s2 = drag(s, m, { x: 190, y: 130 });
    expect(tipOf(s2)).toEqual({ x: 182, y: 120 });
  });

  it('dragging without grabbing does nothing', () => {
    const s = fresh();
    expect(drag(s, m, { x: 182, y: 200 })).toBe(s);
  });

  it('a fast swipe through a rock is caught (sampled every few px)', () => {
    const s = drag(grab(fresh(), START), m, { x: 100, y: 140 });
    expect(s.hearts).toBe(2);
    expect(s.dragging).toBe(false);
    expect(s.lastMiss?.kind).toBe('rock');
    expect(tipOf(s)).toEqual(START);
  });

  it('hitting a wall costs a heart', () => {
    const s = drag(grab(fresh(), START), m, { x: 182, y: 60 });
    expect(s).toMatchObject({ hearts: 2, misses: 1, hits: 1 });
    expect(s.lastMiss?.kind).toBe('wall');
  });

  it('lifting the finger costs a heart; lifting when not holding does not', () => {
    expect(release(fresh())).toMatchObject({ hearts: 3, misses: 0 });
    const s = release(drag(grab(fresh(), START), m, { x: 182, y: 120 }));
    expect(s).toMatchObject({ hearts: 2, misses: 1, lifts: 1, hits: 0, dragging: false });
  });

  it('after a miss the root shrinks back to the last gap it passed', () => {
    let s = walk(grab(fresh(), START), m, DESIGN_TRAIL.slice(0, 4)); // down through gap 1 (row 204)
    expect(s.cpRow).toBe(1);
    const cpTip = s.trail[s.cp];
    expect(gapIndex(m, cpTip)).toBe(1);
    s = drag(s, m, { x: 150, y: 256 + 30 }); // into the row at 284
    expect(s.hearts).toBe(2);
    expect(tipOf(s)).toEqual(cpTip);
    // pick it up again from there and carry on
    s = walk(grab(s, cpTip), m, [cpTip, { x: 50, y: 256 }, ...DESIGN_TRAIL.slice(4)]);
    expect(s.status).toBe('cleared');
    expect(s.finished).toBe(1);
  });

  it('a pause drops the root without a penalty', () => {
    const s = cancelDrag(drag(grab(fresh(), START), m, { x: 182, y: 120 }));
    expect(s).toMatchObject({ dragging: false, hearts: 3 });
    expect(tipOf(s).y).toBe(120);
  });

  it('out of hearts → over', () => {
    let s = fresh();
    for (let i = 0; i < 3; i++) s = release(grab(s, START));
    expect(s).toMatchObject({ hearts: 0, status: 'over' });
    expect(grab(s, START)).toBe(s);
  });

  it('levels: cleared → next level with a fresh root and the same hearts → won after the last', () => {
    let s = release(grab(fresh(), START)); // 2 hearts
    for (let k = 0; k < 3; k++) {
      s = walk(grab(s, START), m, DESIGN_TRAIL);
      expect(s.finished).toBe(k + 1);
      if (k < 2) {
        expect(s.status).toBe('cleared');
        s = nextLevel(s, m);
        expect(s).toMatchObject({ level: k + 1, trail: [START], status: 'play', hearts: 2 });
      }
    }
    expect(s.status).toBe('won');
    expect(nextLevel(s, m)).toBe(s);
  });

  it('a pebble that runs into a tip held still costs a heart', () => {
    const hm = makeMaze(P.hard, 0, 5);
    const mv = hm.movers[0];
    const route = solution(hm);
    // stand in the pebble's band at the gap it sweeps over
    const gap = hm.rows[mv.band === 'top' ? mv.corridor : mv.corridor + 1];
    const g = (gap.gapL + gap.gapR) / 2;
    const s0 = walk(grab(newPlay(P.hard, hm), START), still(hm), route.slice(0, route.findIndex((p) => p.x === g && p.y > mv.y) + 1));
    expect(s0.dragging).toBe(true);
    const inBand = { ...s0, trail: [...s0.trail, { x: g, y: mv.y + mv.h / 2 }] };
    let hit = false;
    for (let t = 0; t < mv.periodMs && !hit; t += 20) hit = tick(inBand, hm, t).misses === 1;
    expect(hit).toBe(true);
    // not while the finger is up
    expect(tick({ ...inBand, dragging: false }, hm, 0)).toMatchObject({ misses: 0 });
  });

  it('trail path string', () => {
    expect(trailPath([{ x: 182, y: 100 }, { x: 182, y: 176 }])).toBe('M182 100 L182 176');
  });
});

describe('rootmaze · result → step (levels_hearts_time)', () => {
  const m = designMaze();
  const score = (raw: ReturnType<typeof result>, mode: 'easy' | 'medium' | 'hard' = 'medium') => scorePlay('rootmaze', raw, mode, 'hero', DEFAULT_SETTINGS).step;

  it('reports the raw values the shared rule reads', () => {
    let s = newPlay(P.medium, m);
    s = walk(grab(s, START), m, DESIGN_TRAIL);
    const r = result(s, { elapsedMs: 20500, seconds: 60, timeUp: false });
    expect(r).toMatchObject({ rawScore: 1, finishedLevels: 1, livesLeft: 3, durationMs: 20500 });
    expect(r.extra).toMatchObject({ levels: 3, timeLeft: 39.5, time_up: 0, misses: 0 });
  });

  it('time up → timeLeft 0, time_up 1', () => {
    const r = result(newPlay(P.medium, m), { elapsedMs: 60000, seconds: 60, timeUp: true });
    expect(r.extra).toMatchObject({ timeLeft: 0, time_up: 1 });
    expect(score(r)).toBe(0);
  });

  it('all levels, all hearts, fast → 10; all levels slowly with 1 heart → lower', () => {
    const won = { ...newPlay(P.medium, m), finished: 3 };
    expect(score(result(won, { elapsedMs: 0, seconds: 60, timeUp: false }))).toBe(10);
    const slow = { ...won, hearts: 1 };
    const st = score(result(slow, { elapsedMs: 55000, seconds: 60, timeUp: false }));
    expect(st).toBeGreaterThanOrEqual(6);
    expect(st).toBeLessThan(10);
    expect(score(result({ ...won, finished: 0 }, { elapsedMs: 9000, seconds: 60, timeUp: false }))).toBe(0);
  });
});
