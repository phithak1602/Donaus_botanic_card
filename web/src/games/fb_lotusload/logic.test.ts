import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep, type Mode, type RawResult } from '@bcq/shared';
import {
  CX,
  ITEMS,
  MAX_HEIGHT,
  PAD_HALF,
  RELOAD_MS,
  STEP_MS,
  TIP_DEG,
  TROLLEY_MS,
  WIND_ACC,
  advance,
  balanceOf,
  balanceWord,
  configFor,
  drop,
  hookPos,
  initState,
  makeCourse,
  predictLanding,
  restTilt,
  resultOf,
  settle,
  supportAt,
  toPad,
  toWorld,
  torque,
  trolleyX,
  windAt,
  withLoadOn,
  type Course,
  type LoadConfig,
  type LoadState,
  type Placed,
} from './logic';

const D = DEFAULT_SETTINGS.difficulty.fb_lotusload;
const MODES: Mode[] = ['easy', 'medium', 'hard'];
const stepFor = (raw: RawResult, mode: Mode) => computeStep('fb_lotusload', raw, mode, DEFAULT_SETTINGS);

const run = (cfg: LoadConfig, c: Course, s: LoadState, ms: number) => advance(cfg, c, s, 0, ms);
/** let go now and run until the item has landed or splashed */
function dropAndSettle(cfg: LoadConfig, c: Course, s: LoadState) {
  let x = drop(c, s).state;
  const events = [];
  for (let n = 0; n < 300 && x.phase === 'falling'; n++) {
    const r = run(cfg, c, x, STEP_MS);
    x = r.state;
    events.push(...r.events);
  }
  return { state: x, events };
}
/** a careful player: waits for the moment whose landing spot (the shadow) keeps the load most level */
function plan(cfg: LoadConfig, c: Course, s: LoadState) {
  let best = 0;
  let bestScore = Infinity;
  for (let w = 0; w < TROLLEY_MS; w += 50) {
    const a = run(cfg, c, s, w).state;
    if (a.phase !== 'ready') continue;
    const p = predictLanding(cfg, c, a);
    if (!p || p.water) continue;
    const sc = Math.abs(restTilt([...a.items, { id: -1, kind: c.seq[a.next], u: p.u, v: p.v }])) * 10 + p.v * 0.02 + w * 0.0005;
    if (sc < bestScore) {
      bestScore = sc;
      best = w;
    }
  }
  return best;
}
function playCareful(cfg: LoadConfig, c: Course) {
  let s = initState(cfg);
  while (!s.over && s.t < cfg.seconds * 1000) {
    if (s.phase === 'ready') {
      s = run(cfg, c, s, plan(cfg, c, s)).state;
      if (s.phase === 'ready') s = drop(c, s).state;
    }
    s = run(cfg, c, s, STEP_MS).state;
  }
  return s;
}
function playHasty(cfg: LoadConfig, c: Course) {
  let s = initState(cfg);
  while (!s.over && s.t < cfg.seconds * 1000) {
    if (s.phase === 'ready') s = drop(c, s).state;
    s = run(cfg, c, s, STEP_MS).state;
  }
  return s;
}

describe('fb_lotusload config + course', () => {
  it('reads the 3 modes from settings', () => {
    expect(configFor(D.easy)).toEqual({ seconds: 60, target: 8, lives: 3, wind: 0 });
    expect(configFor(D.medium)).toEqual({ seconds: 60, target: 10, lives: 3, wind: 0 });
    expect(configFor(D.hard)).toEqual({ seconds: 60, target: 12, lives: 3, wind: WIND_ACC });
    expect(configFor({ wind: 100, lives: 5 })).toMatchObject({ wind: 100, lives: 5, target: 10 });
  });
  it('the same seed gives the same items; the first is the design pot', () => {
    expect(makeCourse(4)).toEqual(makeCourse(4));
    expect(makeCourse(4).seq).not.toEqual(makeCourse(5).seq);
    expect(makeCourse(4).seq[0]).toBe('pot');
  });
  it('the trolley rides across the pad; the hook hangs a rope length below it', () => {
    const xs = Array.from({ length: 40 }, (_, i) => trolleyX((i * TROLLEY_MS) / 40));
    expect(Math.max(...xs) - CX).toBeGreaterThan(100);
    expect(CX - Math.min(...xs)).toBeGreaterThan(100);
    expect(hookPos(0)).toEqual({ x: CX, y: 100 });
  });
  it('wind blows only when settings say so and changes direction', () => {
    const c = makeCourse(1);
    expect(windAt(configFor(D.medium), c, 1234)).toBe(0);
    const w = Array.from({ length: 20 }, (_, i) => windAt(configFor(D.hard), c, i * 300));
    expect(Math.max(...w)).toBeGreaterThan(0);
    expect(Math.min(...w)).toBeLessThan(0);
  });
});

describe('fb_lotusload physics', () => {
  const cfg = configFor(D.medium);
  const c = makeCourse(11);

  it('pad coordinates: world ↔ pad round trip, tilt turns the pad about its bottom centre', () => {
    for (const tilt of [0, 7, -11]) {
      const w = toWorld(40, 30, tilt);
      const p = toPad(w.x, w.y, tilt);
      expect(p.u).toBeCloseTo(40, 6);
      expect(p.v).toBeCloseTo(30, 6);
    }
    expect(toWorld(100, 0, 10).y).toBeGreaterThan(toWorld(100, 0, 0).y); // + tilt = right side down
  });
  it('a falling item keeps the swing speed, falls under gravity and lands on the pad', () => {
    let s = initState(cfg);
    s = run(cfg, c, s, TROLLEY_MS / 4).state; // trolley at the right end, about to come back
    const d = drop(c, s);
    expect(d.ok).toBe(true);
    expect(d.state.falling!.y).toBeCloseTo(hookPos(s.t).y, 6);
    expect(drop(c, d.state).ok).toBe(false); // one at a time
    const r = dropAndSettle(cfg, c, s);
    const landed = r.events.find((e) => e.kind === 'landed');
    expect(landed).toBeTruthy();
    expect(r.state.items).toHaveLength(1);
    expect(r.state.phase).toBe('reload');
    expect(r.state.items[0].v).toBe(0);
    // the next item comes to the hook after a moment
    expect(run(cfg, c, r.state, RELOAD_MS + 20).state.phase).toBe('ready');
  });
  it('predictLanding = where the item really lands', () => {
    let s = initState(cfg);
    for (const w of [300, 900, 1700, 2600]) {
      s = run(cfg, c, s, w).state;
      if (s.phase !== 'ready') s = run(cfg, c, s, RELOAD_MS + 20).state;
      const p = predictLanding(cfg, c, s)!;
      const r = dropAndSettle(cfg, c, s);
      if (p.water) expect(r.events.some((e) => e.kind === 'splash')).toBe(true);
      else expect(r.state.items.at(-1)).toMatchObject({ u: p.u, v: p.v });
      s = r.state;
    }
  });
  it('the pad tilts toward the heavier side and settles at the load’s resting tilt', () => {
    const items: Placed[] = [{ id: 0, kind: 'rock', u: 60, v: 0 }];
    expect(torque(items)).toBe(180);
    expect(restTilt(items)).toBeGreaterThan(0);
    const s = run(cfg, c, { ...initState(cfg), items, phase: 'reload', reloadAt: 1e9 }, 6000).state;
    expect(s.tilt).toBeCloseTo(restTilt(items), 1);
    expect(balanceOf(s)).toBeGreaterThan(0);
    expect(balanceWord(balanceOf(s))).toBe('right_little');
    expect(balanceWord(0.8)).toBe('right_lot');
    expect(balanceWord(0.02)).toBe('level');
    expect(balanceWord(-0.3)).toBe('left_little');
  });
  it('items stack on a centred item, slide off an off-centre one and never heap higher than the limit', () => {
    const base: Placed = { id: 0, kind: 'pot', u: 0, v: 0 };
    expect(settle([base], 5, 'frog')).toEqual({ u: 5, v: ITEMS.pot.h });
    const slid = settle([base], 30, 'frog')!;
    expect(slid.v).toBe(0);
    expect(slid.u).toBeGreaterThan(50);
    expect(settle([], PAD_HALF + 20, 'frog')).toBeNull(); // off the pad → water
    expect(supportAt([], PAD_HALF + 20, 60)).toBeNull();
    // a tall column: the next item rolls down the side
    const col: Placed[] = [0, 1, 2].map((i) => ({ id: i, kind: 'pot', u: 0, v: i * ITEMS.pot.h }));
    const top = settle(col, 0, 'pot');
    expect(top === null || top.v + ITEMS.pot.h <= MAX_HEIGHT).toBe(true);
  });
  it('tipping too far: the outermost item on the low side and its load slide off (−1 life)', () => {
    const items: Placed[] = [
      { id: 0, kind: 'rock', u: 110, v: 0 },
      { id: 1, kind: 'rock', u: 110, v: ITEMS.rock.h },
      { id: 2, kind: 'frog', u: -20, v: 0 },
    ];
    expect(withLoadOn(items, items[0]).map((i) => i.id)).toEqual([0, 1]);
    const r = run(cfg, c, { ...initState(cfg), items, phase: 'reload', reloadAt: 1e9 }, 3000);
    const slid = r.events.find((e) => e.kind === 'slid');
    expect(slid).toMatchObject({ ids: [0, 1], side: 1 });
    expect(r.state.items.map((i) => i.id)).toEqual([2]);
    expect(r.state).toMatchObject({ lives: 2, slid: 2 });
    expect(Math.abs(r.state.tilt)).toBeLessThan(TIP_DEG);
  });
  it('missing the pad: splash, −1 life; lives gone → over', () => {
    let s: LoadState = { ...initState(cfg), lives: 1 };
    // wait until the landing shadow says water (trolley far out, moving outward)
    for (let n = 0; n < 400; n++) {
      const p = predictLanding(cfg, c, s);
      if (p?.water) break;
      s = run(cfg, c, s, STEP_MS).state;
    }
    expect(predictLanding(cfg, c, s)).toMatchObject({ water: true });
    const r = dropAndSettle(cfg, c, s);
    expect(r.events.map((e) => e.kind)).toEqual(['splash', 'over']);
    expect(r.state).toMatchObject({ over: 'lives', lives: 0, missed: 1 });
  });
  it('is deterministic', () => {
    expect(playHasty(cfg, c)).toEqual(playHasty(cfg, makeCourse(11)));
  });
});

describe('fb_lotusload result → step (shared ratio_of_param target_items)', () => {
  for (const m of MODES) {
    it(`${m}: a careful player (watches the landing shadow, keeps it level) loads the target → step 10`, () => {
      const cfg = configFor(D[m]);
      for (const seed of [1, 3, 4]) {
        const s = playCareful(cfg, makeCourse(seed));
        expect(s.over).toBe('cleared');
        expect(s.t).toBeLessThan(cfg.seconds * 1000);
        const raw = resultOf(cfg, s, s.t, false, {});
        expect(raw.rawScore).toBe(cfg.target);
        expect(stepFor(raw, m)).toBe(10);
      }
    });
    it(`${m}: letting go without looking → lives gone, lower step`, () => {
      const cfg = configFor(D[m]);
      const s = playHasty(cfg, makeCourse(7));
      expect(s.over).toBe('lives');
      expect(stepFor(resultOf(cfg, s, s.t, false, {}), m)).toBeLessThan(10);
    });
  }
  it('step = round(items on the pad ÷ target_items × 10); time up reported', () => {
    expect(stepFor({ rawScore: 4, durationMs: 60000 }, 'easy')).toBe(5);
    expect(stepFor({ rawScore: 5, durationMs: 60000 }, 'medium')).toBe(5);
    expect(stepFor({ rawScore: 6, durationMs: 60000 }, 'hard')).toBe(5);
    const cfg = configFor(D.easy);
    expect(resultOf(cfg, initState(cfg), 60000, true, {})).toMatchObject({ rawScore: 0, livesLeft: 3, extra: { time_up: 1, target_items: 8 } });
  });
});
