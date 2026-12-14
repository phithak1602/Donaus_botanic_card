import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep, type Mode, type RawResult } from '@bcq/shared';
import {
  JUMP_MS,
  SPLASH_MS,
  STEP_MS,
  Y_MID,
  advance,
  cameraX,
  catchR,
  configFor,
  covers,
  frogView,
  holdMs,
  initState,
  jump,
  makeCourse,
  padViews,
  padY,
  resultOf,
  type FrogConfig,
  type FrogState,
  type Pad,
} from './logic';

const D = DEFAULT_SETTINGS.difficulty.fb_frog;
const MODES: Mode[] = ['easy', 'medium', 'hard'];
const stepFor = (raw: RawResult, mode: Mode) => computeStep('fb_frog', raw, mode, DEFAULT_SETTINGS);

/** run the simulation for ms in one call */
const run = (cfg: FrogConfig, course: Pad[], s: FrogState, ms: number) => advance(cfg, course, s, 0, ms);
/** wait (in fixed steps) until the next pad covers the ring, then tap */
function waitAndJump(cfg: FrogConfig, course: Pad[], s0: FrogState) {
  let s = s0;
  for (let n = 0; n < 2000 && !covers(course[s.at + 1], s.t); n++) s = run(cfg, course, s, STEP_MS).state;
  return jump(course, s);
}
/** a good player: jumps whenever the next pad covers the ring */
function playWell(cfg: FrogConfig, course: Pad[]) {
  let s = initState(cfg);
  while (!s.over && s.t < cfg.seconds * 1000) {
    if (s.phase === 'stand' && covers(course[s.at + 1], s.t)) s = jump(course, s).state;
    s = run(cfg, course, s, STEP_MS).state;
  }
  return s;
}

describe('fb_frog config', () => {
  it('reads the 3 modes from settings', () => {
    expect(configFor(D.easy)).toEqual({ seconds: 60, target: 12, lives: 3, sinkK: 0.8 });
    expect(configFor(D.medium)).toEqual({ seconds: 60, target: 15, lives: 3, sinkK: 1 });
    expect(configFor(D.hard)).toEqual({ seconds: 60, target: 18, lives: 3, sinkK: 1.25 });
  });
  it('accepts numbers and lives from settings, falls back on bad values', () => {
    expect(configFor({ seconds: 45, target_pads: 9, sink_speed: 2, lives: 5 })).toEqual({ seconds: 45, target: 9, lives: 5, sinkK: 2 });
    expect(configFor({ sink_speed: 'weird' }).sinkK).toBe(1);
    expect(configFor({}).target).toBe(15);
  });
});

describe('fb_frog course', () => {
  const cfg = configFor(D.medium);
  it('is the same for the same seed and differs for another', () => {
    expect(makeCourse(cfg, 7)).toEqual(makeCourse(cfg, 7));
    expect(makeCourse(cfg, 7)).not.toEqual(makeCourse(cfg, 8));
  });
  it('starts on the biggest, still pad on the frog line; the next pads bob across the line', () => {
    const c = makeCourse(cfg, 3);
    expect(c[0].amp).toBe(0);
    expect(padY(c[0], 1234)).toBe(Y_MID);
    expect(c.length).toBeGreaterThan(cfg.target + 40);
    for (const p of c.slice(1)) {
      expect(Math.abs(p.off)).toBeLessThan(p.amp); // the pad's path always crosses the ring
      expect(p.x - c[p.i - 1].x).toBe(150);
    }
  });
  it('big pads hold longer and catch over a longer stretch; sink speed shortens the hold', () => {
    const c = makeCourse(cfg, 3);
    const small = { ...c[1], s: 80 };
    const big = { ...c[1], s: 120 };
    expect(holdMs(cfg, big)).toBeGreaterThan(holdMs(cfg, small));
    expect(catchR(big)).toBeGreaterThan(catchR(small));
    expect(holdMs(configFor(D.hard), small)).toBeLessThan(holdMs(configFor(D.easy), small));
    const covered = (p: Pad) => {
      let n = 0;
      for (let t = 0; t < p.period; t += 5) if (covers(p, t)) n++;
      return n;
    };
    expect(covered(big)).toBeGreaterThan(covered(small));
  });
  it('a pad always gets back to the ring before the pad under the frog has sunk (every mode)', () => {
    for (const m of MODES) {
      const k = configFor(D[m]);
      for (const p of makeCourse(k, 11).slice(1, 60)) {
        let longest = 0;
        let gap = 0;
        for (let t = 0; t < p.period * 2; t += 10) {
          gap = covers(p, t) ? 0 : gap + 10;
          longest = Math.max(longest, gap);
        }
        expect(longest).toBeLessThan(holdMs(k, { ...p, s: 80 }) - 300);
      }
    }
  });
});

describe('fb_frog rules', () => {
  const cfg = configFor(D.medium);
  const course = makeCourse(cfg, 42);

  it('tap when the next pad covers the ring → the frog lands on it (+1), the camera follows', () => {
    const r = waitAndJump(cfg, course, initState(cfg));
    expect(r.outcome).toBe('ok');
    const caughtY = r.state.jump!.toY;
    const mid = run(cfg, course, r.state, JUMP_MS / 2).state;
    expect(frogView(course, mid).air).toBeGreaterThan(0.5);
    expect(cameraX(course, mid)).toBeGreaterThan(cameraX(course, r.state));
    // the caught pad stops bobbing
    expect(padViews(cfg, course, mid).find((v) => v.i === 1)!.y).toBe(caughtY);
    const done = run(cfg, course, r.state, JUMP_MS + 20);
    expect(done.events).toContainEqual({ kind: 'landed', pad: 1 });
    expect(done.state).toMatchObject({ phase: 'stand', at: 1, crossed: 1, lives: 3, standY: caughtY });
    expect(cameraX(course, done.state)).toBe(course[1].x - 100);
  });

  it('tap when the pad is away from the ring → splash (−1 life), then back on the pad it left', () => {
    let s = initState(cfg);
    while (covers(course[1], s.t)) s = run(cfg, course, s, STEP_MS).state;
    const r = jump(course, s);
    expect(r.outcome).toBe('miss');
    const sp = run(cfg, course, r.state, JUMP_MS + 20);
    expect(sp.events.map((e) => e.kind)).toEqual(['splash']);
    expect(sp.state).toMatchObject({ phase: 'splash', lives: 2, crossed: 0, splashes: 1 });
    expect(frogView(course, sp.state).inWater).toBe(true);
    const back = run(cfg, course, sp.state, SPLASH_MS + 20);
    expect(back.events).toContainEqual({ kind: 'respawn' });
    expect(back.state).toMatchObject({ phase: 'stand', at: 0, lives: 2 });
    expect(back.state.standSince).toBeGreaterThan(sp.state.t); // the pad floated up again
  });

  it('taps during a jump or a splash are ignored', () => {
    const r = waitAndJump(cfg, course, initState(cfg));
    expect(jump(course, r.state).outcome).toBe('ignored');
  });

  it('staying too long: the pad sinks under the frog (splash, −1 life)', () => {
    const s = initState(cfg);
    const hold = holdMs(cfg, course[0]);
    const before = run(cfg, course, s, hold - 50).state;
    expect(before.phase).toBe('stand');
    const v = padViews(cfg, course, before).find((q) => q.i === 0)!;
    expect(v.wobble).toBe(true);
    expect(v.sink).toBeGreaterThan(0.4);
    const after = run(cfg, course, before, 100);
    expect(after.events).toContainEqual(expect.objectContaining({ kind: 'splash', reason: 'sank' }));
    expect(after.state.lives).toBe(2);
  });

  it('lives run out → over (lives)', () => {
    let s = initState(cfg);
    for (let n = 0; n < 3; n++) {
      while (s.phase !== 'stand' || covers(course[s.at + 1], s.t)) s = run(cfg, course, s, STEP_MS).state;
      s = run(cfg, course, jump(course, s).state, JUMP_MS + SPLASH_MS + 40).state;
    }
    expect(s.lives).toBe(0);
    expect(s.over).toBe('lives');
    const r = resultOf(cfg, s, 9000, false, {});
    expect(r).toMatchObject({ rawScore: 0, livesLeft: 0, extra: { splashes: 3, jumps: 3, time_up: 0, target_pads: 15 } });
  });

  it('is deterministic: same course + same taps = same state', () => {
    const a = playWell(cfg, course);
    const b = playWell(cfg, makeCourse(cfg, 42));
    expect(a).toEqual(b);
  });

  it('advance carries the remainder of a fixed step', () => {
    const r = advance(cfg, course, initState(cfg), 0, STEP_MS * 2.5);
    expect(r.state.t).toBeCloseTo(STEP_MS * 2);
    expect(r.carryMs).toBeCloseTo(STEP_MS / 2);
  });
});

describe('fb_frog result → step (shared ratio_of_param target_pads)', () => {
  for (const m of MODES) {
    it(`${m}: a good player reaches the target in time → step 10`, () => {
      const cfg = configFor(D[m]);
      for (const seed of [1, 2, 3]) {
        const s = playWell(cfg, makeCourse(cfg, seed));
        expect(s.over).toBe('cleared');
        expect(s.t).toBeLessThan(cfg.seconds * 1000);
        expect(s.lives).toBe(cfg.lives);
        const raw = resultOf(cfg, s, s.t, false, {});
        expect(raw.rawScore).toBe(cfg.target);
        expect(stepFor(raw, m)).toBe(10);
      }
    });
  }
  it('step = round(crossed ÷ target_pads × 10)', () => {
    expect(stepFor({ rawScore: 6, durationMs: 60000 }, 'easy')).toBe(5);
    expect(stepFor({ rawScore: 9, durationMs: 60000 }, 'medium')).toBe(6);
    expect(stepFor({ rawScore: 9, durationMs: 60000 }, 'hard')).toBe(5);
    expect(stepFor({ rawScore: 0, durationMs: 60000 }, 'hard')).toBe(0);
  });
  it('time up is reported', () => {
    const cfg = configFor(D.easy);
    expect(resultOf(cfg, initState(cfg), 60000, true, {}).extra).toMatchObject({ time_up: 1, crossed: 0 });
  });
});
