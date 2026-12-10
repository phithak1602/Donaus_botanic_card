import { describe, expect, it } from 'vitest';
import defaults from '../../../../shared/src/defaults.generated.json';
import { computeStep, DEFAULT_SETTINGS } from '@bcq/shared';
import {
  advance,
  autopilot,
  circleRect,
  configFor,
  Course,
  DESIGN,
  FIXED_DT,
  gapCenter,
  hitsGate,
  initState,
  press,
  release,
  SPEEDS,
  step,
  visibleGates,
  type Config,
  type State,
} from './logic';

type Mode = 'easy' | 'medium' | 'hard';
const P = (defaults as { difficulty: Record<string, Record<Mode, Record<string, unknown>>> }).difficulty.pollinator;
const cfgOf = (m: Mode) => configFor(P[m] as never);

/** Play up to `seconds` with a controller deciding hold/release every step. */
function play(cfg: Config, seed: number, ctrl: (s: State, c: Course) => boolean, seconds = 60) {
  const course = new Course(cfg, seed);
  let s = initState(cfg);
  const events: string[] = [];
  for (let k = 0; k < seconds / FIXED_DT && !s.over; k++) {
    const want = ctrl(s, course);
    s = want ? press(cfg, s) : release(s);
    const r = step(cfg, course, s);
    s = r.state;
    events.push(...r.events.map((e) => e.kind));
  }
  return { s, events };
}

describe('pollinator config (settings.difficulty.pollinator)', () => {
  it('reads lives, target flowers and speed per mode', () => {
    const e = cfgOf('easy'), m = cfgOf('medium'), h = cfgOf('hard');
    expect([e.lives, m.lives, h.lives]).toEqual([5, 3, 3]);
    expect([e.target, m.target, h.target]).toEqual([10, 10, 10]);
    expect(e.speed).toBe(SPEEDS.slow);
    expect(m.speed).toBe(SPEEDS.normal);
    expect(h.speed).toBe(SPEEDS.fast);
    expect(e.speed).toBeLessThan(m.speed);
    expect(m.speed).toBeLessThan(h.speed);
    expect(h.gap).toBeLessThan(e.gap);
  });

  it('only hard has swaying vines', () => {
    expect(cfgOf('easy').swayAmp).toBe(0);
    expect(cfgOf('medium').swayAmp).toBe(0);
    expect(cfgOf('hard').swayAmp).toBeGreaterThan(0);
  });

  it('falls back to sane values for missing or numeric params', () => {
    const c = configFor({});
    expect(c.lives).toBe(3);
    expect(c.target).toBe(10);
    expect(c.speed).toBe(SPEEDS.normal);
    expect(configFor({ speed: 150, flowers: 6, lives: 4 })).toMatchObject({ speed: 150, target: 6, lives: 4 });
  });
});

describe('pollinator course', () => {
  it('is deterministic for a seed and differs between seeds', () => {
    const cfg = cfgOf('medium');
    const a = new Course(cfg, 7), b = new Course(cfg, 7), c = new Course(cfg, 8);
    const ga = [0, 1, 2, 3, 4, 5].map((i) => a.gate(i));
    expect([5, 4, 3, 2, 1, 0].map((i) => b.gate(i)).reverse()).toEqual(ga);
    expect(ga.map((g) => g.baseY)).not.toEqual([0, 1, 2, 3, 4, 5].map((i) => c.gate(i).baseY));
  });

  it.each(['easy', 'medium', 'hard'] as Mode[])('%s: gaps stay on screen, gates are evenly spaced and reachable', (mode) => {
    const cfg = cfgOf(mode);
    for (let seed = 1; seed <= 30; seed++) {
      const course = new Course(cfg, seed);
      for (let i = 0; i < 40; i++) {
        const g = course.gate(i);
        expect(g.x).toBe(cfg.firstGateX + i * cfg.spacing);
        for (const t of [0, 0.7, 1.3, 2.1]) {
          const c = gapCenter(cfg, g, t);
          expect(c - cfg.gap / 2).toBeGreaterThanOrEqual(cfg.margin - 1e-9);
          expect(c + cfg.gap / 2).toBeLessThanOrEqual(cfg.H - cfg.margin + 1e-9);
          // the orchid sits well inside the opening
          const oy = c + g.orchidDy;
          expect(oy - cfg.flowerR).toBeGreaterThan(c - cfg.gap / 2);
          expect(oy + cfg.flowerR).toBeLessThan(c + cfg.gap / 2);
        }
        if (i > 0) expect(Math.abs(g.baseY - course.gate(i - 1).baseY)).toBeLessThanOrEqual(cfg.maxDelta + 1e-9);
      }
    }
  });

  it('vines sway only in hard', () => {
    const h = cfgOf('hard');
    const g = new Course(h, 3).gate(0);
    expect(gapCenter(h, g, 0)).not.toBeCloseTo(gapCenter(h, g, h.swayPeriod / 4), 1);
    const m = cfgOf('medium');
    const gm = new Course(m, 3).gate(0);
    expect(gapCenter(m, gm, 0)).toBe(gapCenter(m, gm, 1.7));
  });

  it('lists only gates on screen', () => {
    const cfg = cfgOf('medium');
    const course = new Course(cfg, 1);
    const s = { ...initState(cfg), dist: 500 };
    const gs = visibleGates(course, s, -60, cfg.W + 60);
    expect(gs.length).toBeGreaterThan(0);
    for (const g of gs) {
      expect(g.x - s.dist).toBeGreaterThanOrEqual(-60);
      expect(g.x - s.dist).toBeLessThanOrEqual(cfg.W + 60);
    }
  });
});

describe('pollinator flight', () => {
  const cfg = cfgOf('medium');

  it('sinks when released and rises while held; a tap gives a hop', () => {
    const course = new Course(cfg, 1);
    let s = initState(cfg);
    const y0 = s.y;
    for (let k = 0; k < 20; k++) s = step(cfg, course, s).state;
    expect(s.y).toBeGreaterThan(y0);
    const yDown = s.y;
    s = press(cfg, s);
    expect(s.vy).toBeLessThanOrEqual(-cfg.kick);
    expect(s.presses).toBe(1);
    for (let k = 0; k < 20; k++) s = step(cfg, course, s).state;
    expect(s.y).toBeLessThan(yDown);
    s = release(s);
    expect(s.holding).toBe(false);
  });

  it('a second press while holding is ignored (no double hop)', () => {
    const s = press(cfg, initState(cfg));
    expect(press(cfg, s)).toBe(s);
  });

  it('roof and floor stop the bee without costing a life', () => {
    const course = new Course({ ...cfg, firstGateX: 1e6 }, 1);
    let s = press(cfg, initState(cfg));
    for (let k = 0; k < 90; k++) s = step(cfg, course, s).state;
    expect(s.y).toBe(cfg.beeR);
    s = release(s);
    for (let k = 0; k < 150; k++) s = step(cfg, course, s).state;
    expect(s.y).toBe(cfg.H - cfg.beeR);
    expect(s.lives).toBe(cfg.lives);
  });

  it('circle/rectangle overlap', () => {
    expect(circleRect(0, 0, 5, 3, -1, 10, 1)).toBe(true);
    expect(circleRect(0, 0, 5, 6, -1, 10, 1)).toBe(false);
    expect(circleRect(0, 0, 5, 4, 4, 10, 10)).toBe(false); // corner just outside the radius
  });

  it('touching a branch or fern costs one life, then a grace period', () => {
    const course = new Course(cfg, 5);
    const g = course.gate(0);
    // place the bee right on the gate, inside the fern (below the opening)
    const dist = g.x - cfg.beeX;
    let s: State = { ...initState(cfg), dist, y: cfg.H - cfg.beeR };
    expect(hitsGate(cfg, g, 0, dist, s.y)).toBe(true);
    expect(hitsGate(cfg, g, 0, dist, gapCenter(cfg, g, 0))).toBe(false);
    let r = step(cfg, course, s);
    expect(r.events.map((e) => e.kind)).toContain('hit');
    expect(r.state.lives).toBe(cfg.lives - 1);
    s = r.state;
    r = step(cfg, course, s);
    expect(r.state.lives).toBe(cfg.lives - 1); // still in grace
    expect(r.state.over).toBeNull();
  });

  it('pollinates an orchid once when the bee touches it', () => {
    const course = new Course(cfg, 5);
    const g = course.gate(0);
    const dist = g.x - cfg.beeX;
    const s: State = { ...initState(cfg), dist, y: gapCenter(cfg, g, 0) + g.orchidDy };
    const r = step(cfg, course, s);
    expect(r.events.filter((e) => e.kind === 'flower')).toHaveLength(1);
    expect(r.state.flowers).toBe(1);
    const r2 = step(cfg, course, r.state);
    expect(r2.events.filter((e) => e.kind === 'flower')).toHaveLength(0);
    expect(r2.state.flowers).toBe(1);
  });

  it('ends as "lost" when the last life is gone', () => {
    const { s, events } = play(cfg, 2, () => false);
    expect(s.over).toBe('lost');
    expect(s.lives).toBe(0);
    expect(s.hits).toBe(cfg.lives);
    expect(events.filter((e) => e === 'hit')).toHaveLength(cfg.lives);
  });

  it('advance() steps in fixed increments and carries the remainder', () => {
    const course = new Course(cfg, 1);
    const s = initState(cfg);
    const a = advance(cfg, course, s, 0, 1000 / 60 * 3 + 5);
    expect(a.state.t).toBeCloseTo(3 * FIXED_DT, 9);
    expect(a.carryMs).toBeCloseTo(5, 6);
    const b = advance(cfg, course, s, 0, 5000); // a stalled tab: capped, no teleport
    expect(b.state.t).toBeCloseTo(8 * FIXED_DT, 9);
    expect(b.carryMs).toBe(0);
  });

  it('a game over state does not change', () => {
    const course = new Course(cfg, 1);
    const s: State = { ...initState(cfg), over: 'won' };
    expect(step(cfg, course, s).state).toBe(s);
    expect(press(cfg, s)).toBe(s);
  });
});

describe('pollinator playthroughs (step = flowers reached)', () => {
  const stepOf = (mode: Mode, flowers: number) =>
    computeStep('pollinator', { rawScore: flowers, durationMs: 1 }, mode, DEFAULT_SETTINGS);

  it.each(['easy', 'medium'] as Mode[])('%s: a good player reaches all 10 orchids within the time', (mode) => {
    const cfg = cfgOf(mode);
    for (let seed = 1; seed <= 40; seed++) {
      const { s } = play(cfg, seed, (st, c) => autopilot(cfg, c, st));
      expect(s.over, `seed ${seed}`).toBe('won');
      expect(s.flowers).toBe(10);
      expect(s.t).toBeLessThan(60);
      expect(stepOf(mode, s.flowers)).toBe(10);
    }
  });

  it('hard: swaying vines catch even a good player now and then, but most courses can be finished', () => {
    const cfg = cfgOf('hard');
    let won = 0, hits = 0, low = 10;
    for (let seed = 1; seed <= 50; seed++) {
      const { s } = play(cfg, seed, (st, c) => autopilot(cfg, c, st));
      if (s.over === 'won') won++;
      hits += s.hits;
      low = Math.min(low, stepOf('hard', s.flowers));
    }
    expect(won).toBeGreaterThanOrEqual(45);
    expect(low).toBeGreaterThanOrEqual(5);
    // more contact than in medium
    let medHits = 0;
    const m = cfgOf('medium');
    for (let seed = 1; seed <= 50; seed++) medHits += play(m, seed, (st, c) => autopilot(m, c, st)).s.hits;
    expect(hits).toBeGreaterThan(medHits);
  });

  it('a player who never touches the screen gets nothing', () => {
    for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
      const { s } = play(cfgOf(mode), 11, () => false);
      expect(s.over).toBe('lost');
      expect(stepOf(mode, s.flowers)).toBeLessThanOrEqual(1);
    }
  });

  it('a clumsy player (late reactions) does worse in hard than in easy', () => {
    const avg = (mode: Mode) => {
      const cfg = cfgOf(mode);
      let sum = 0;
      for (let seed = 1; seed <= 20; seed++) {
        // reacts to where the bee was ~0.25 s ago and looks too far ahead
        const hist: State[] = [];
        const { s } = play(cfg, seed, (st, c) => {
          hist.push(st);
          const old = hist[Math.max(0, hist.length - 15)];
          return autopilot(cfg, c, { ...st, y: old.y, vy: old.vy }, 0.05);
        });
        sum += s.flowers;
      }
      return sum / 20;
    };
    const e = avg('easy'), h = avg('hard');
    expect(e).toBeGreaterThan(h);
  });
});

describe('pollinator design state', () => {
  it('matches the design screenshot sample', () => {
    expect(DESIGN.flowers).toBe(4);
    expect(DESIGN.lives).toBe(2);
    expect(DESIGN.clock).toBe(38);
    expect(DESIGN.orchids).toHaveLength(3);
    expect(DESIGN.pollen).toHaveLength(6);
    expect(DESIGN.pollen[5]).toEqual({ x: 260, y: 230, dur: 2.8, delay: 1.5 });
  });
});
