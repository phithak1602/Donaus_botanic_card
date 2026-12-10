import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep, type Mode } from '@bcq/shared';
import {
  BFLY_PX,
  DESIGN,
  FLIGHT,
  PITCH_MAX,
  PITCH_MIN,
  RESPAWN_MS,
  RING_R,
  configFor,
  designGame,
  guideTo,
  isAlive,
  isDone,
  lockOn,
  makeGame,
  placeAll,
  posAt,
  project,
  resultOf,
  targetOf,
  tryCatch,
  type BflyGame,
  type BflyState,
  type Screen,
} from './logic';
import { angleDiff } from '../_shared/gyro';

const D = DEFAULT_SETTINGS.difficulty.butterfly_ar;
const MODES: Mode[] = ['easy', 'medium', 'hard'];
const SCR: Screen = { w: 390, h: 480, k: 844 / 70 };

/** view that puts butterfly `slot` exactly in the ring centre at time t */
const aimAt = (game: BflyGame, st: BflyState, slot: number, t: number) => {
  const b = st.flock.find((x) => x.slot === slot)!;
  return posAt(game, b, t);
};

/** plays a perfect game: always aims at a butterfly of the mission colour that is in the air */
function playPerfect(game: BflyGame, st0: BflyState, stepMs = 900) {
  let st = st0;
  let t = 0;
  const outcomes: string[] = [];
  for (let guard = 0; guard < 500 && !isDone(game, st); guard++) {
    t += stepMs;
    const target = targetOf(game, st);
    const b = st.flock.find((x) => isAlive(x, t) && x.species === target);
    if (!b) continue;
    const r = tryCatch(game, st, aimAt(game, st, b.slot, t), SCR, t);
    outcomes.push(r.outcome);
    st = r.st;
  }
  return { st, outcomes, t };
}

describe('butterfly_ar config', () => {
  it('reads the 3 modes from settings', () => {
    const e = configFor(D.easy),
      m = configFor(D.medium),
      h = configFor(D.hard);
    expect([e.seconds, m.seconds, h.seconds]).toEqual([60, 60, 60]);
    expect([e.targets, m.targets, h.targets]).toEqual([10, 10, 10]);
    expect([e.species, m.species, h.species]).toEqual([2, 3, 4]);
    expect([e.speed, m.speed, h.speed]).toEqual(['slow', 'normal', 'normal']);
    expect([e.erratic, m.erratic, h.erratic]).toEqual([false, false, true]);
  });
  it('one mission per species, the targets split between them', () => {
    expect(configFor(D.easy).quotas).toEqual([5, 5]);
    expect(configFor(D.medium).quotas).toEqual([4, 3, 3]);
    expect(configFor(D.hard).quotas).toEqual([3, 3, 2, 2]);
    expect(configFor({ targets: 2, species: 4 }).quotas).toEqual([1, 1]);
    for (const m of MODES) {
      const c = configFor(D[m]);
      expect(c.quotas.reduce((a, b) => a + b, 0)).toBe(c.targets);
    }
  });
  it('flock: more butterflies than species, numbers from settings win', () => {
    expect(configFor(D.easy).flock).toBe(5);
    expect(configFor(D.hard).flock).toBe(9);
    expect(configFor({ species: 3, flock: 12 }).flock).toBe(12);
    expect(configFor({ species: 9 }).species).toBe(4);
    expect(configFor({}).seconds).toBe(60);
  });
});

describe('butterfly_ar flock', () => {
  it('is seeded: same seed same game', () => {
    const cfg = configFor(D.hard);
    expect(makeGame(cfg, 7)).toEqual(makeGame(cfg, 7));
    expect(makeGame(cfg, 7)).not.toEqual(makeGame(cfg, 8));
  });
  it('every species flies (≥ 2 each), missions use each species once', () => {
    for (const m of MODES) {
      const cfg = configFor(D[m]);
      for (const seed of [1, 2, 3, 99]) {
        const { game, st } = makeGame(cfg, seed);
        expect(game.chosen).toHaveLength(cfg.species);
        expect(new Set(game.order).size).toBe(cfg.quotas.length);
        game.order.forEach((s) => expect(game.chosen).toContain(s));
        for (const s of game.chosen) expect(st.flock.filter((b) => b.species === s).length).toBeGreaterThanOrEqual(2);
        expect(st.flock).toHaveLength(cfg.flock);
      }
    }
  });
  it('homes spread evenly all around the player', () => {
    const { st } = makeGame(configFor(D.medium), 5);
    const h = st.flock.map((b) => b.home).sort((a, b) => a - b);
    const gaps = h.map((v, i) => (i ? v - h[i - 1] : v + 360 - h[h.length - 1]));
    gaps.forEach((g) => expect(g).toBeCloseTo(360 / h.length, 6));
  });
  it('only hard has erratic flyers (some, not all)', () => {
    expect(makeGame(configFor(D.easy), 3).st.flock.some((b) => b.erratic)).toBe(false);
    expect(makeGame(configFor(D.medium), 3).st.flock.some((b) => b.erratic)).toBe(false);
    const hard = makeGame(configFor(D.hard), 3).st.flock;
    const n = hard.filter((b) => b.erratic).length;
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThan(hard.length);
  });
});

describe('butterfly_ar flight', () => {
  it('stays near home and inside the pitch range, moves continuously', () => {
    for (const m of MODES) {
      const { game, st } = makeGame(configFor(D[m]), 11);
      for (const b of st.flock) {
        const f = b.erratic ? FLIGHT.erratic : FLIGHT[game.cfg.speed];
        let prev = posAt(game, b, 0);
        for (let t = 16; t < 20_000; t += 16) {
          const p = posAt(game, b, t);
          expect(Math.abs(angleDiff(p.yaw, b.home))).toBeLessThanOrEqual(f.range + 1e-6);
          expect(p.pitch).toBeGreaterThanOrEqual(PITCH_MIN);
          expect(p.pitch).toBeLessThanOrEqual(PITCH_MAX);
          // no jumps between frames (≤ 2 legs worth of travel per 16 ms)
          expect(Math.abs(angleDiff(p.yaw, prev.yaw))).toBeLessThan(((2 * f.range) / f.segMs) * 16 * 1.6 + 1e-6);
          prev = p;
        }
      }
    }
  });
  it('slow (easy) is slower than normal, erratic is the fastest', () => {
    const travel = (mode: Mode, erratic?: boolean) => {
      const { game, st } = makeGame(configFor(D[mode]), 21);
      const list = st.flock.filter((b) => (erratic == null ? true : b.erratic === erratic));
      let sum = 0;
      for (const b of list) {
        let prev = posAt(game, b, 0);
        for (let t = 50; t <= 30_000; t += 50) {
          const p = posAt(game, b, t);
          sum += Math.hypot(angleDiff(p.yaw, prev.yaw), p.pitch - prev.pitch);
          prev = p;
        }
      }
      return sum / list.length;
    };
    expect(travel('easy')).toBeLessThan(travel('medium'));
    expect(travel('hard', true)).toBeGreaterThan(travel('hard', false));
  });
});

describe('butterfly_ar sights', () => {
  it('project: the view centre is the ring centre; 1° = k px', () => {
    const v = { yaw: 350, pitch: 5 };
    expect(project({ yaw: 350, pitch: 5 }, v, SCR)).toEqual({ x: SCR.w / 2, y: SCR.h / 2 });
    const p = project({ yaw: 2, pitch: 7 }, v, SCR);
    expect(p.x).toBeCloseTo(SCR.w / 2 + 12 * SCR.k, 6);
    expect(p.y).toBeCloseTo(SCR.h / 2 - 2 * SCR.k, 6);
  });
  it('placeAll marks visibility and hides butterflies not born yet', () => {
    const { game, st } = makeGame(configFor(D.medium), 4);
    const b = st.flock[0];
    const all = placeAll(game, st, posAt(game, b, 1000), SCR, 1000);
    expect(all.find((s) => s.b.slot === 0)!.visible).toBe(true);
    expect(all.find((s) => s.b.slot === 0)!.d).toBeCloseTo(0, 6);
    const far = all.filter((s) => Math.abs(s.x - SCR.w / 2) > SCR.w / 2 + BFLY_PX);
    far.forEach((s) => expect(s.visible).toBe(false));
    const later = { ...st, flock: st.flock.map((x) => (x.slot === 0 ? { ...x, bornMs: 5000 } : x)) };
    expect(placeAll(game, later, { yaw: 0, pitch: 0 }, SCR, 1000).some((s) => s.b.slot === 0)).toBe(false);
  });
  it('lockOn prefers the mission colour inside the ring, then the nearest', () => {
    const mk = (slot: number, species: 'orange' | 'blue', d: number) => ({
      b: { slot, species } as never,
      x: 0,
      y: 0,
      d,
      visible: true,
    });
    expect(lockOn([mk(0, 'blue', 5), mk(1, 'orange', 40)], 'orange')!.b).toMatchObject({ slot: 1 });
    expect(lockOn([mk(0, 'blue', 5), mk(1, 'blue', 40)], 'orange')!.b).toMatchObject({ slot: 0 });
    expect(lockOn([mk(0, 'orange', RING_R + 1)], 'orange')).toBeNull();
    expect(lockOn([], 'orange')).toBeNull();
  });
  it('guideTo points at the nearest butterfly of the mission colour only while none is on screen', () => {
    const at = (slot: number, species: 'orange' | 'blue', x: number, y: number, visible: boolean) => ({
      b: { slot, species } as never,
      x,
      y,
      d: Math.hypot(x - SCR.w / 2, y - SCR.h / 2),
      visible,
    });
    const cx = SCR.w / 2, cy = SCR.h / 2;
    // behind on the left (far) and on the right (nearer): the right one, straight right = 0°
    expect(guideTo([at(0, 'orange', cx - 2000, cy, false), at(1, 'orange', cx + 900, cy, false), at(2, 'blue', cx, cy, true)], 'orange', SCR)).toEqual({ angle: 0, slot: 1 });
    // below = 90°, left = 180°
    expect(guideTo([at(0, 'orange', cx, cy + 700, false)], 'orange', SCR)!.angle).toBeCloseTo(90, 6);
    expect(Math.abs(guideTo([at(0, 'orange', cx - 700, cy, false)], 'orange', SCR)!.angle)).toBeCloseTo(180, 6);
    // one on screen: no arrow; none of that colour in the air / no mission: no arrow
    expect(guideTo([at(0, 'orange', cx + 20, cy, true), at(1, 'orange', cx + 900, cy, false)], 'orange', SCR)).toBeNull();
    expect(guideTo([at(0, 'blue', cx + 900, cy, false)], 'orange', SCR)).toBeNull();
    expect(guideTo([at(0, 'orange', cx + 900, cy, false)], null, SCR)).toBeNull();
  });
  it('in a real game the arrow turns the player to a butterfly of the mission colour', () => {
    const { game, st } = makeGame(configFor(D.hard), 7);
    const target = targetOf(game, st)!;
    // look away from every butterfly of that colour: straight up at the sky
    const list = placeAll(game, st, { yaw: 0, pitch: 85 }, SCR, 1000);
    const g = guideTo(list, target, SCR);
    expect(g).not.toBeNull();
    expect(st.flock.find((b) => b.slot === g!.slot)!.species).toBe(target);
  });
});

describe('butterfly_ar catching', () => {
  const setup = () => makeGame(configFor(D.medium), 42);
  it('right colour in the ring = +1, it leaves and a new one comes after RESPAWN_MS', () => {
    const { game, st } = setup();
    const target = targetOf(game, st)!;
    const b = st.flock.find((x) => x.species === target)!;
    const r = tryCatch(game, st, aimAt(game, st, b.slot, 500), SCR, 500);
    expect(r.outcome).toBe('hit');
    expect(r.st.caught).toBe(1);
    expect(r.hit!.b.slot).toBe(b.slot);
    const nb = r.st.flock.find((x) => x.slot === b.slot)!;
    expect(nb.gen).toBe(1);
    expect(nb.bornMs).toBe(500 + RESPAWN_MS);
    expect(isAlive(nb, 600)).toBe(false);
    expect(isAlive(nb, 500 + RESPAWN_MS)).toBe(true);
    expect(st.caught).toBe(0); // pure
  });
  it('wrong colour = not counted, stays; nothing in the ring = miss', () => {
    const { game, st } = setup();
    const target = targetOf(game, st)!;
    const w = st.flock.find((x) => x.species !== target)!;
    // aim exactly at a wrong one with no target of the mission colour in the ring
    let t = 0;
    let r = tryCatch(game, st, aimAt(game, st, w.slot, t), SCR, t);
    for (t = 100; r.outcome !== 'wrong' && t < 20_000; t += 100)
      r = tryCatch(game, st, aimAt(game, st, w.slot, t), SCR, t);
    expect(r.outcome).toBe('wrong');
    expect(r.st.wrong).toBe(1);
    expect(r.st.caught).toBe(0);
    expect(r.st.flock).toBe(st.flock);
    // look at the floor: nothing there
    const m = tryCatch(game, st, { yaw: 0, pitch: -80 }, SCR, 0);
    expect(m.outcome).toBe('miss');
    expect(m.st.misses).toBe(1);
  });
  it('tapping a butterfly counts only when it is in the ring', () => {
    const { game, st } = setup();
    const target = targetOf(game, st)!;
    const b = st.flock.find((x) => x.species === target)!;
    const p = aimAt(game, st, b.slot, 0);
    const away = { yaw: p.yaw + 40, pitch: p.pitch };
    expect(tryCatch(game, st, away, SCR, 0, b.slot).outcome).toBe('miss');
    expect(tryCatch(game, st, p, SCR, 0, b.slot).outcome).toBe('hit');
  });
  it('missions advance by quota and the game ends at the target count', () => {
    for (const m of MODES) {
      for (const seed of [1, 42, 777]) {
        const { game, st } = makeGame(configFor(D[m]), seed);
        const res = playPerfect(game, st);
        expect(res.st.caught).toBe(game.cfg.targets);
        expect(isDone(game, res.st)).toBe(true);
        expect(res.st.wrong).toBe(0);
        expect(res.outcomes.filter((o) => o === 'mission')).toHaveLength(game.cfg.quotas.length - 1);
        expect(res.outcomes[res.outcomes.length - 1]).toBe('done');
        expect(res.st.mission).toBe(game.cfg.quotas.length);
        // a 10/10 game fits in 60 s with one catch every 0.9 s even with respawns
        expect(res.t).toBeLessThan(game.cfg.seconds * 1000);
        // after the end nothing counts
        expect(tryCatch(game, res.st, { yaw: 0, pitch: 0 }, SCR, res.t + 10).st).toBe(res.st);
      }
    }
  });
  it('the mission colour is always in the air (respawns favour it)', () => {
    for (const m of MODES) {
      const { game, st: s0 } = makeGame(configFor(D[m]), 5);
      let st = s0;
      let t = 0;
      while (!isDone(game, st)) {
        t += 300;
        const target = targetOf(game, st)!;
        const fly = st.flock.filter((b) => b.species === target && b.bornMs <= t + RESPAWN_MS);
        expect(fly.length).toBeGreaterThanOrEqual(1);
        const b = st.flock.find((x) => isAlive(x, t) && x.species === target);
        if (b) st = tryCatch(game, st, aimAt(game, st, b.slot, t), SCR, t).st;
      }
    }
  });
});

describe('butterfly_ar result → step (count, max 10)', () => {
  it('rawScore = right-colour catches; extra has the counters', () => {
    const { game, st } = makeGame(configFor(D.medium), 9);
    const done = playPerfect(game, st).st;
    const r = resultOf(game, { ...done, wrong: 2, misses: 3 }, 41_234.6, false, { taps: 15 });
    expect(r.rawScore).toBe(10);
    expect(r.durationMs).toBe(41_235);
    expect(r.extra).toEqual({
      targets: 10,
      caught: 10,
      wrong: 2,
      misses: 3,
      missions: 3,
      missions_done: 3,
      time_up: 0,
    });
    for (const m of MODES) expect(computeStep('butterfly_ar', r, m, DEFAULT_SETTINGS)).toBe(10);
  });
  it('time up with some catches; nothing caught = step 0', () => {
    const { game, st } = makeGame(configFor(D.hard), 9);
    const part = resultOf(game, { ...st, caught: 6, mission: 2, inMission: 0 }, 60_000, true, undefined);
    expect(part.extra).toMatchObject({ caught: 6, missions_done: 2, time_up: 1 });
    expect(computeStep('butterfly_ar', part, 'hard', DEFAULT_SETTINGS)).toBe(6);
    const none = resultOf(game, st, 60_000, true, undefined);
    expect(none.rawScore).toBe(0);
    expect(computeStep('butterfly_ar', none, 'easy', DEFAULT_SETTINGS)).toBe(0);
  });
});

describe('butterfly_ar design preset', () => {
  it('mission 2/3 orange, 5/10, the 4 design butterflies', () => {
    const { game, st } = designGame();
    expect(targetOf(game, st)).toBe('orange');
    expect(st.mission + 1).toBe(2);
    expect(game.cfg.quotas).toHaveLength(3);
    expect(st.caught).toBe(5);
    expect(st.flock.map((b) => b.species)).toEqual(DESIGN.birds.map((d) => d.species));
  });
});
