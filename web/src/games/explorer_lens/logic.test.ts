import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep } from '@bcq/shared';
import { rng } from '../_shared/rng';
import {
  FRAME_PX,
  MAX_DT_MS,
  STILL_DEAD_PX_S,
  STILL_MAX_PX_S,
  configFor,
  designState,
  framingScore,
  holdLeftS,
  holdProgress,
  holdScore,
  initialState,
  isDone,
  placeTarget,
  resetTrail,
  resultOf,
  speedOf,
  stillnessScore,
  tick,
  type Bounds,
  type LensConfig,
  type LensState,
  type Vec,
} from './logic';

const D = DEFAULT_SETTINGS.difficulty.explorer_lens;
const BOUNDS: Bounds = { minX: -165, maxX: 165, minY: -280, maxY: 300 };

/** Runs the game at 60 fps with the view given by `path(t)` until `ms` passed or all photos are taken. */
function play(cfg: LensConfig, st: LensState, path: (t: number) => Vec, ms: number, start = 0) {
  let t = start;
  const shots: number[] = [];
  while (t < start + ms && !isDone(st, cfg)) {
    t += 1000 / 60;
    const r = tick(st, cfg, path(t), t, 1000 / 60);
    st = r.st;
    if (r.shot != null) shots.push(r.shot);
  }
  return { st, shots, t };
}

describe('configFor', () => {
  it('reads the 3 modes from settings', () => {
    const e = configFor(D.easy);
    const m = configFor(D.medium);
    const h = configFor(D.hard);
    expect([e.frame, m.frame, h.frame]).toEqual(['wide', 'standard', 'narrow']);
    expect([e.holdMs, m.holdMs, h.holdMs]).toEqual([1000, 2000, 3000]);
    expect([e.shots, m.shots, h.shots]).toEqual([3, 3, 3]);
    expect(m.lensPx).toBe(260); // the design's lens
    expect(e.tolPx).toBeGreaterThan(m.tolPx);
    expect(m.tolPx).toBeGreaterThan(h.tolPx);
    expect(e.seconds).toBeNull();
  });
  it('falls back to safe values for junk params', () => {
    const c = configFor({ frame: 'huge', hold_s: -3, shots: 0, seconds: 'x' } as never);
    expect(c.frame).toBe('standard');
    expect(c.lensPx).toBe(FRAME_PX.standard);
    expect(c.holdMs).toBe(200);
    expect(c.shots).toBe(1);
    expect(configFor(undefined).holdMs).toBe(2000);
    expect(configFor({ seconds: 90 }).seconds).toBe(90);
  });
});

describe('scores', () => {
  const cfg = configFor(D.medium);
  it('framing is 1 near the centre and 0 at the tolerance', () => {
    expect(framingScore(0, cfg)).toBe(1);
    expect(framingScore(cfg.tolPx * 0.1, cfg)).toBe(1);
    expect(framingScore(cfg.tolPx, cfg)).toBe(0);
    expect(framingScore(cfg.tolPx * 2, cfg)).toBe(0);
    const mid = framingScore(cfg.tolPx * 0.575, cfg);
    expect(mid).toBeCloseTo(0.5, 2);
  });
  it('stillness is 1 when still and 0 when moving fast', () => {
    expect(stillnessScore(0)).toBe(1);
    expect(stillnessScore(STILL_DEAD_PX_S)).toBe(1);
    expect(stillnessScore(STILL_MAX_PX_S)).toBe(0);
    expect(stillnessScore(1000)).toBe(0);
    expect(stillnessScore((STILL_DEAD_PX_S + STILL_MAX_PX_S) / 2)).toBeCloseTo(0.5, 5);
    expect(stillnessScore(NaN)).toBe(1);
  });
  it('speed = path length over the window', () => {
    const trail = [
      { x: 0, y: 0, t: 0 },
      { x: 30, y: 0, t: 100 },
      { x: 30, y: 40, t: 200 },
      { x: 30, y: 40, t: 300 },
    ];
    expect(speedOf(trail, 300)).toBeCloseTo(((30 + 40) * 1000) / 300, 5);
    // samples older than the window do not count
    expect(speedOf(trail, 1000)).toBe(0);
  });
  it('a hold scores mean stillness × mean framing', () => {
    expect(holdScore({ ms: 0, w: 0, still: 0, frame: 0 })).toBe(0);
    expect(holdScore({ ms: 1000, w: 1000, still: 1000, frame: 1000 })).toBe(1);
    expect(holdScore({ ms: 1000, w: 1000, still: 500, frame: 800 })).toBeCloseTo(0.4, 5);
  });
});

describe('tick', () => {
  for (const mode of ['easy', 'medium', 'hard'] as const) {
    it(`${mode}: holding the centred plant still takes a perfect photo after hold_s`, () => {
      const cfg = configFor(D[mode]);
      const st = initialState({ x: 0, y: 0 }, { x: 0, y: 0 });
      const before = play(cfg, st, () => ({ x: 0, y: 0 }), cfg.holdMs - 50);
      expect(before.shots).toEqual([]);
      expect(holdProgress(before.st, cfg)).toBeGreaterThan(0.9);
      const after = play(cfg, before.st, () => ({ x: 0, y: 0 }), 200, before.t);
      expect(after.shots).toHaveLength(1);
      expect(after.shots[0]).toBe(1);
      expect(after.st.hold.ms).toBeLessThan(250);
    });
  }

  it('out of the frame: nothing is held, the hold restarts', () => {
    const cfg = configFor(D.medium);
    let st = initialState({ x: 0, y: 0 }, { x: 0, y: 0 });
    st = play(cfg, st, () => ({ x: 0, y: 0 }), 1000).st;
    expect(st.hold.ms).toBeGreaterThan(900);
    st = tick(st, cfg, { x: cfg.tolPx + 5, y: 0 }, 1100, 16).st;
    expect(st.inFrame).toBe(false);
    expect(st.hold.ms).toBe(0);
    const far = play(cfg, st, () => ({ x: cfg.tolPx + 5, y: 0 }), 5000, 1100);
    expect(far.shots).toEqual([]);
  });

  it('a plant off-centre scores lower framing', () => {
    const cfg = configFor(D.medium);
    const off = { x: cfg.tolPx * 0.6, y: 0 };
    const st = initialState(off, { x: 0, y: 0 });
    const r = play(cfg, st, () => off, cfg.holdMs + 100);
    expect(r.shots).toHaveLength(1);
    expect(r.shots[0]).toBeCloseTo(framingScore(cfg.tolPx * 0.6, cfg), 2);
    expect(r.shots[0]).toBeLessThan(0.6);
  });

  it('shaking (moderate) still takes the photo but with a low score', () => {
    const cfg = configFor(D.easy);
    const st = initialState({ x: 0, y: 0 }, { x: 0, y: 0 });
    // ±6 px every 50 ms ≈ 120 px/s
    const shake = (t: number) => ({ x: Math.floor(t / 50) % 2 ? 6 : 0, y: 0 });
    const r = play(cfg, st, shake, 3000);
    expect(r.shots.length).toBeGreaterThanOrEqual(1);
    expect(r.shots[0]).toBeGreaterThan(0.2);
    expect(r.shots[0]).toBeLessThan(0.7);
  });

  it('moving fast pauses the hold (it does not grow)', () => {
    const cfg = configFor(D.easy);
    const st = initialState({ x: 0, y: 0 }, { x: 0, y: 0 });
    const wild = (t: number) => ({ x: Math.floor(t / 17) % 2 ? 20 : -20, y: 0 }); // ~2,400 px/s, still in frame
    const r = play(cfg, st, wild, 3000);
    expect(r.shots).toEqual([]);
    expect(r.st.hold.ms).toBeLessThan(100); // only the first frames, before the speed window fills
    expect(r.st.steady).toBeLessThan(0.1);
  });

  it('a long frame (throttled tab) counts at most MAX_DT_MS', () => {
    const cfg = configFor(D.easy);
    const st = initialState({ x: 0, y: 0 }, { x: 0, y: 0 });
    const r = tick(st, cfg, { x: 0, y: 0 }, 5000, 5000);
    expect(r.st.hold.ms).toBe(MAX_DT_MS);
    expect(r.shot).toBeUndefined();
  });

  it('resetTrail forgets a jump (resume after pause) so it is not counted as shaking', () => {
    const cfg = configFor(D.easy);
    let st = initialState({ x: 0, y: 0 }, { x: 200, y: 0 });
    st = tick(st, cfg, { x: 0, y: 0 }, 16, 16).st;
    expect(st.hold.ms).toBe(0);
    st = resetTrail(st, { x: 200, y: 0 }, 5000);
    const r = tick(st, cfg, { x: 200, y: 0 }, 5016, 16);
    expect(r.st.inFrame).toBe(true);
    expect(r.st.hold.ms).toBe(16);
    expect(r.st.hold.still).toBe(16);
  });

  it('stops after the last photo', () => {
    const cfg = configFor(D.easy);
    let st = initialState({ x: 0, y: 0 }, { x: 0, y: 0 });
    const r = play(cfg, st, () => ({ x: 0, y: 0 }), 10_000);
    st = r.st;
    expect(st.shots).toEqual([1, 1, 1]);
    expect(isDone(st, cfg)).toBe(true);
    expect(tick(st, cfg, { x: 0, y: 0 }, 99_999, 16).st).toBe(st);
  });

  it('the countdown shows whole seconds left', () => {
    const cfg = configFor(D.hard);
    const st = initialState({ x: 0, y: 0 }, { x: 0, y: 0 });
    expect(holdLeftS(st, cfg)).toBe(3);
    const r = play(cfg, st, () => ({ x: 0, y: 0 }), 1500);
    expect(holdLeftS(r.st, cfg)).toBe(2);
  });
});

describe('placeTarget', () => {
  it('puts the plant outside the frame but on screen', () => {
    for (const mode of ['easy', 'medium', 'hard'] as const) {
      const cfg = configFor(D[mode]);
      const r = rng(7);
      for (let i = 0; i < 200; i++) {
        const view = { x: i * 13, y: -i * 7 };
        const t = placeTarget(view, cfg, BOUNDS, r);
        const o = { x: t.x - view.x, y: t.y - view.y };
        expect(Math.hypot(o.x, o.y)).toBeGreaterThan(cfg.tolPx);
        expect(o.x).toBeGreaterThanOrEqual(BOUNDS.minX);
        expect(o.x).toBeLessThanOrEqual(BOUNDS.maxX);
        expect(o.y).toBeGreaterThanOrEqual(BOUNDS.minY);
        expect(o.y).toBeLessThanOrEqual(BOUNDS.maxY);
      }
    }
  });
  it('is repeatable with the same seed', () => {
    const cfg = configFor(D.medium);
    expect(placeTarget({ x: 0, y: 0 }, cfg, BOUNDS, rng(42))).toEqual(placeTarget({ x: 0, y: 0 }, cfg, BOUNDS, rng(42)));
  });
  it('very small bounds: still returns a point inside them', () => {
    const cfg = configFor(D.easy);
    const tiny = { minX: -20, maxX: 20, minY: -20, maxY: 20 };
    const t = placeTarget({ x: 0, y: 0 }, cfg, tiny, rng(1));
    expect(Math.abs(t.x)).toBeLessThanOrEqual(20);
    expect(Math.abs(t.y)).toBeLessThanOrEqual(20);
  });
});

describe('resultOf + shared step rule', () => {
  const s = DEFAULT_SETTINGS;
  const step = (raw: ReturnType<typeof resultOf>, mode: 'easy' | 'medium' | 'hard' = 'medium') => computeStep('explorer_lens', raw, mode, s);

  it('3 perfect photos = step 10', () => {
    const cfg = configFor(D.medium);
    const raw = resultOf({ ...initialState({ x: 0, y: 0 }, { x: 0, y: 0 }), shots: [1, 1, 1] }, cfg, 20_000, false, { taps: 0 });
    expect(raw.extra).toEqual({ shots: [1, 1, 1], shots_taken: 3, time_up: 0 });
    expect(raw.rawScore).toBe(100);
    expect(raw.finishedLevels).toBe(3);
    expect(raw.durationMs).toBe(20_000);
    expect(step(raw)).toBe(10);
  });
  it('missing photos count as 0 (ended early with "ดูผล")', () => {
    const cfg = configFor(D.easy);
    const raw = resultOf({ ...initialState({ x: 0, y: 0 }, { x: 0, y: 0 }), shots: [0.9] }, cfg, 8000, false);
    expect(raw.rawScore).toBe(30);
    expect(step(raw, 'easy')).toBe(3);
    const none = resultOf(initialState({ x: 0, y: 0 }, { x: 0, y: 0 }), cfg, 3000, true);
    expect(none.extra?.time_up).toBe(1);
    expect(step(none, 'easy')).toBe(0);
  });
  it('rounds scores to 3 decimals and clamps them', () => {
    const cfg = configFor(D.hard);
    const raw = resultOf({ ...initialState({ x: 0, y: 0 }, { x: 0, y: 0 }), shots: [0.12345, 1.5, -1] }, cfg, 30_000, false);
    expect(raw.extra?.shots).toEqual([0.123, 1, 0]);
    expect(step(raw, 'hard')).toBe(Math.round(((0.123 + 1 + 0) / 3) * 10));
  });
  it('a played game: steady = high step, shaky = low step', () => {
    for (const mode of ['easy', 'medium', 'hard'] as const) {
      const cfg = configFor(D[mode]);
      const steady = play(cfg, initialState({ x: 0, y: 0 }, { x: 0, y: 0 }), () => ({ x: 3, y: -2 }), 20_000);
      expect(step(resultOf(steady.st, cfg, steady.t, false), mode)).toBe(10);
      const shake = (t: number) => ({ x: Math.floor(t / 50) % 2 ? 7 : 0, y: 0 });
      const shaky = play(cfg, initialState({ x: 0, y: 0 }, { x: 0, y: 0 }), shake, 30_000);
      expect(shaky.st.shots).toHaveLength(3);
      expect(step(resultOf(shaky.st, cfg, shaky.t, false), mode)).toBeLessThanOrEqual(5);
    }
  });
});

describe('designState', () => {
  it('matches the screenshot: photo 2 of 3, ring at 2/3', () => {
    const cfg = configFor(D.medium);
    const st = designState(cfg);
    expect(st.shots).toHaveLength(1);
    expect(holdProgress(st, cfg)).toBeCloseTo(2 / 3, 5);
    expect(st.steady).toBe(0.78);
    expect(st.inFrame).toBe(true);
  });
});
