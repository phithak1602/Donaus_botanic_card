import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, scorePlay } from '@bcq/shared';
import {
  BOLLS,
  BOLL_AT,
  BOLL_GAP_MS,
  CARE,
  DIG,
  DIG_TAPS,
  DONE,
  FIRST_PEST_MS,
  HARVEST,
  PESTS,
  SEEDS,
  SOW,
  SOW_ZERO,
  WATER,
  WATER_RATE,
  WEED_AT,
  WORM_AT,
  bollOpen,
  canNext,
  catchPest,
  designCarePlay,
  designPlantPlay,
  digAcc,
  digTap,
  holeDist,
  holeIn,
  levelAt,
  makeBolls,
  makePests,
  newPlay,
  nextPhase,
  pestVisible,
  pick,
  pourStart,
  pourStop,
  result,
  sow,
  sowAcc,
  specFor,
  stageAcc,
  stagesDone,
  tick,
  visiblePests,
  waterAcc,
  waterZone,
  type Play,
} from './logic';

const P = DEFAULT_SETTINGS.difficulty.cotton;
type M = 'easy' | 'medium' | 'hard';
const MODES: M[] = ['easy', 'medium', 'hard'];
const step = (raw: ReturnType<typeof result>, mode: M = 'medium') => scorePlay('cotton', raw, mode, 'hero', DEFAULT_SETTINGS).step;

/** ms of holding needed to bring the gauge from 0 to the middle of the band */
const holdFor = (s: Play) => (((s.spec.band[0] + s.spec.band[1]) / 2 / WATER_RATE) * 1000);

/** perfect plant phase: 4 taps on the hole, seed in the centre, water to the band middle, next. Returns [state, t]. */
function plantPerfect(s: Play, t0 = 0): [Play, number] {
  let x = s;
  for (let i = 0; i < DIG_TAPS; i++) x = digTap(x, true);
  x = sow(x, 0);
  let t = t0 + 1000;
  x = pourStart(x, t);
  t += holdFor(x);
  x = pourStop(x, t);
  x = nextPhase(x, t);
  return [x, t];
}

/** perfect care phase: every frame (50 ms) catch every visible pest and pick every open boll */
function carePerfect(s: Play, t0: number, until = 60_000): [Play, number] {
  let x = s;
  let t = t0;
  while (x.stage !== DONE && t < t0 + until) {
    t += 50;
    x = tick(x, t);
    for (const q of visiblePests(x, t)) x = catchPest(x, q.id, t);
    if (x.stage === HARVEST) for (const b of x.bolls) if (!b.picked && bollOpen(x, b, t)) x = pick(x, b.slot, t);
  }
  return [x, t];
}

describe('spec from settings.difficulty.cotton', () => {
  it('maps the seed and pest levels of every mode', () => {
    expect(P.easy).toMatchObject({ seed: 'easy', pests: 'low', seconds: 120 });
    for (const m of MODES) {
      const sp = specFor(P[m]);
      expect(sp.seconds).toBe(120);
      expect(sp.band).toEqual(SEEDS[String(P[m].seed)].band);
      expect(sp.weeds).toBe(PESTS[String(P[m].pests)].weeds);
    }
  });
  it('harder modes: narrower water band, tighter sowing, more and faster pests', () => {
    const [e, m, h] = MODES.map((k) => specFor(P[k]));
    expect(e.band[1] - e.band[0]).toBeGreaterThan(m.band[1] - m.band[0]);
    expect(m.band[1] - m.band[0]).toBeGreaterThan(h.band[1] - h.band[0]);
    expect(e.sowOk).toBeGreaterThan(m.sowOk);
    expect(m.sowOk).toBeGreaterThan(h.sowOk);
    expect(e.weeds + e.worms + e.harvestWorms).toBeLessThan(m.weeds + m.worms + m.harvestWorms);
    expect(m.weeds + m.worms + m.harvestWorms).toBeLessThan(h.weeds + h.worms + h.harvestWorms);
    expect(e.wormLifeMs).toBeGreaterThan(h.wormLifeMs);
    expect(e.gapMs).toBeGreaterThan(h.gapMs);
  });
  it('medium band = the design gauge (just-right zone 30 %..50 % from the top)', () => {
    expect(specFor(P.medium).band).toEqual([0.5, 0.7]);
  });
  it('unknown labels fall back to standard / normal, seconds default 120', () => {
    const sp = specFor({ seed: 'x', pests: 'y' });
    expect(sp.band).toEqual(SEEDS.standard.band);
    expect(sp.worms).toBe(PESTS.normal.worms);
    expect(sp.seconds).toBe(120);
  });
  it('pest slots fit the design positions', () => {
    for (const k of Object.values(PESTS)) {
      expect(k.weeds).toBeLessThanOrEqual(WEED_AT.length);
      expect(k.worms + k.harvestWorms).toBeLessThanOrEqual(WORM_AT.length + 1);
    }
  });
});

describe('accuracy per stage', () => {
  it('dig = hits / (needed + misses)', () => {
    expect(digAcc(DIG_TAPS, 0)).toBe(1);
    expect(digAcc(DIG_TAPS, DIG_TAPS)).toBe(0.5);
    expect(digAcc(2, 0)).toBe(0.5);
    expect(digAcc(0, 3)).toBe(0);
  });
  it('sow = 1 inside the tolerance, falls to 0 at SOW_ZERO hole radii', () => {
    expect(sowAcc(null, 0.45)).toBe(0);
    expect(sowAcc(0, 0.45)).toBe(1);
    expect(sowAcc(0.45, 0.45)).toBe(1);
    expect(sowAcc(SOW_ZERO, 0.45)).toBe(0);
    expect(sowAcc(5, 0.45)).toBe(0);
    const mid = sowAcc((0.45 + SOW_ZERO) / 2, 0.45);
    expect(mid).toBeCloseTo(0.5, 5);
  });
  it('water = 1 in the band, linear to 0 at 0.3 outside, 0 when nothing was poured', () => {
    const b: [number, number] = [0.5, 0.7];
    expect(waterAcc(0, b)).toBe(0);
    expect(waterAcc(0.5, b)).toBe(1);
    expect(waterAcc(0.6, b)).toBe(1);
    expect(waterAcc(0.7, b)).toBe(1);
    expect(waterAcc(0.35, b)).toBeCloseTo(0.5, 5);
    expect(waterAcc(0.85, b)).toBeCloseTo(0.5, 5);
    expect(waterAcc(1, b)).toBe(0);
    expect(waterZone(0.4, b)).toBe('low');
    expect(waterZone(0.6, b)).toBe('ok');
    expect(waterZone(0.71, b)).toBe('high');
  });
});

describe('plant phase', () => {
  it('digging needs DIG_TAPS hits, misses only lower the accuracy', () => {
    let s = newPlay(P.medium, 1);
    s = digTap(s, false);
    expect(s.stage).toBe(DIG);
    for (let i = 0; i < DIG_TAPS - 1; i++) s = digTap(s, true);
    expect(s.stage).toBe(DIG);
    s = digTap(s, true);
    expect(s.stage).toBe(SOW);
    expect(stageAcc(s, 0)[0]).toBeCloseTo(DIG_TAPS / (DIG_TAPS + 1), 5);
    expect(digTap(s, true)).toBe(s); // not digging any more
  });
  it('sowing is one try and moves on to watering', () => {
    let s = newPlay(P.hard, 1);
    expect(sow(s, 0)).toBe(s); // hole not dug yet
    for (let i = 0; i < DIG_TAPS; i++) s = digTap(s, true);
    s = sow(s, 0.9);
    expect(s.stage).toBe(WATER);
    expect(s.sowD).toBe(0.9);
    expect(sow(s, 0)).toBe(s);
    expect(stageAcc(s, 0)[1]).toBeCloseTo(sowAcc(0.9, s.spec.sowOk), 5);
    expect(sow({ ...s, stage: SOW }, Number.NaN).stage).toBe(SOW);
  });
  it('holding fills the gauge at WATER_RATE, several pours add up, capped at 1', () => {
    let s = sow([0, 1, 2, 3].reduce((x) => digTap(x, true), newPlay(P.medium, 1)), 0);
    expect(pourStart({ ...s, stage: SOW }, 0).pourFrom).toBeNull();
    s = pourStart(s, 1000);
    expect(pourStart(s, 1500)).toBe(s); // already pouring
    expect(levelAt(s, 2000)).toBeCloseTo(WATER_RATE, 5);
    s = pourStop(s, 2000);
    expect(pourStop(s, 2500)).toBe(s);
    expect(levelAt(s, 9999)).toBeCloseTo(WATER_RATE, 5); // not pouring: stays
    s = pourStop(pourStart(s, 3000), 4000);
    expect(s.level).toBeCloseTo(2 * WATER_RATE, 5);
    expect(levelAt(pourStart(s, 0), 60_000)).toBe(1);
  });
  it('"next stage" needs some water and ends the pour', () => {
    let s = sow([0, 1, 2, 3].reduce((x) => digTap(x, true), newPlay(P.medium, 1)), 0);
    expect(canNext(s, 0)).toBe(false);
    expect(nextPhase(s, 0)).toBe(s);
    s = pourStart(s, 0);
    expect(canNext(s, 0)).toBe(false);
    expect(canNext(s, 100)).toBe(true);
    s = nextPhase(s, 2400);
    expect(s.stage).toBe(CARE);
    expect(s.stageStart).toBe(2400);
    expect(s.pourFrom).toBeNull();
    expect(s.level).toBeCloseTo(0.6, 5);
    expect(stageAcc(s, 99_999)[2]).toBe(1);
  });
  it('the hole of the background lands where the design draws it (364 × 622 frame)', () => {
    const h = holeIn(364, 622);
    expect(h.cx).toBeGreaterThan(170);
    expect(h.cx).toBeLessThan(195);
    expect(h.cy).toBeGreaterThan(215);
    expect(h.cy).toBeLessThan(245);
    expect(holeDist(h, h.cx, h.cy)).toBe(0);
    expect(holeDist(h, h.cx + h.rx, h.cy)).toBeCloseTo(1, 5);
    expect(holeDist(h, h.cx, h.cy - h.ry)).toBeCloseTo(1, 5);
    const wide = holeIn(454, 622); // 480 px phone: cover by width, hole stays centred
    expect(Math.abs(wide.cx - 227)).toBeLessThan(3);
  });
});

describe('care phase', () => {
  it('pests come one by one from FIRST_PEST_MS, worms bore in after wormLifeMs, weeds stay', () => {
    for (const m of MODES) {
      const sp = specFor(P[m]);
      const pests = makePests(sp, 7);
      const care = pests.filter((q) => q.stage === CARE);
      expect(care.filter((q) => q.kind === 'weed')).toHaveLength(sp.weeds);
      expect(care.filter((q) => q.kind === 'worm')).toHaveLength(sp.worms);
      expect(pests.filter((q) => q.stage === HARVEST)).toHaveLength(sp.harvestWorms);
      expect(care.map((q) => q.at)).toEqual(care.map((_, i) => FIRST_PEST_MS + i * sp.gapMs));
      // two visible worms never share a spot
      const worms = pests.filter((q) => q.kind === 'worm');
      expect(new Set(worms.map((q) => q.slot)).size).toBe(Math.min(worms.length, WORM_AT.length));
      expect(new Set(care.filter((q) => q.kind === 'weed').map((q) => q.slot)).size).toBe(sp.weeds);
    }
  });
  it('same seed → same pests and bolls; another seed differs', () => {
    expect(newPlay(P.hard, 5)).toEqual(newPlay(P.hard, 5));
    const a = JSON.stringify([newPlay(P.hard, 5).pests, newPlay(P.hard, 5).bolls]);
    const b = JSON.stringify([newPlay(P.hard, 6).pests, newPlay(P.hard, 6).bolls]);
    expect(a).not.toBe(b);
  });
  it('catching, escaping and moving on to the harvest', () => {
    const [s0, t0] = plantPerfect(newPlay(P.medium, 3));
    expect(visiblePests(s0, t0)).toHaveLength(0);
    const first = s0.pests[0];
    expect(catchPest(s0, first.id, t0)).toBe(s0); // not there yet
    const t1 = t0 + first.at;
    expect(pestVisible(s0, first, t1)).toBe(true);
    const caught = catchPest(s0, first.id, t1);
    expect(caught.pests[0].state).toBe('done');
    expect(catchPest(caught, first.id, t1)).toBe(caught);
    // let everything else run out: worms escape, weeds wait
    let s = tick(caught, t0 + 60_000);
    const care = s.pests.filter((q) => q.stage === CARE);
    expect(care.filter((q) => q.kind === 'worm' && q.id !== first.id).every((q) => q.state === 'gone')).toBe(true);
    expect(s.stage).toBe(CARE); // weeds still there
    for (const q of care.filter((x) => x.kind === 'weed' && x.state === 'wait')) s = catchPest(s, q.id, t0 + 60_000);
    expect(s.stage).toBe(HARVEST);
    expect(s.stageStart).toBe(t0 + 60_000);
    const doneN = s.pests.filter((q) => q.stage === CARE && q.state === 'done').length;
    expect(stageAcc(s, t0 + 60_000)[3]).toBeCloseTo(doneN / care.length, 5);
    expect(doneN).toBeLessThan(care.length);
  });
  it('tick does nothing outside the care phase and keeps the same object when nothing changes', () => {
    const s = newPlay(P.easy, 1);
    expect(tick(s, 5000)).toBe(s);
    const [c, t] = plantPerfect(newPlay(P.easy, 1));
    expect(tick(c, t + 10)).toBe(c);
  });
  it('bolls: two open at once, then one every BOLL_GAP_MS; picking a closed boll is wrong', () => {
    const bolls = makeBolls(9);
    expect(bolls).toHaveLength(BOLLS);
    expect(bolls.filter((b) => b.openAt === 0)).toHaveLength(2);
    expect(Math.max(...bolls.map((b) => b.openAt))).toBe((BOLLS - 2) * BOLL_GAP_MS);
    let s: Play = { ...newPlay(P.easy, 9), stage: HARVEST, stageStart: 1000, pests: [] };
    const late = s.bolls.find((b) => b.openAt > 0)!;
    s = pick(s, late.slot, 1000);
    expect(s.wrong).toBe(1);
    expect(s.fluff).toBe(0);
    const early = s.bolls.find((b) => b.openAt === 0)!;
    s = pick(s, early.slot, 1000);
    expect(s.fluff).toBe(1);
    expect(pick(s, early.slot, 1000)).toBe(s); // already picked
    expect(pick(s, 99, 1000)).toBe(s);
    for (const b of s.bolls) s = pick(s, b.slot, 1000 + 10_000);
    expect(s.stage).toBe(DONE);
    expect(stageAcc(s, 0)[4]).toBeCloseTo(BOLLS / (BOLLS + 1), 5);
  });
});

describe('whole game and steps (shared step rule)', () => {
  for (const m of MODES) {
    it(`${m}: perfect play → 100 % → step 10 well inside the time`, () => {
      const [a, t1] = plantPerfect(newPlay(P[m], 42));
      const [s, t2] = carePerfect(a, t1);
      expect(s.stage).toBe(DONE);
      expect(stagesDone(s)).toBe(5);
      expect(stageAcc(s, t2)).toEqual([1, 1, 1, 1, 1]);
      expect(t2).toBeLessThan(60_000);
      const raw = result(s, { t: t2, elapsedMs: t2, seconds: 120, timeUp: false });
      expect(raw.rawScore).toBe(100);
      expect(raw.finishedLevels).toBe(5);
      expect(raw.extra).toMatchObject({ time_up: 0, stage_acc: [100, 100, 100, 100, 100], fluff: 6, wrong: 0, dig_misses: 0 });
      expect(raw.extra!.pests_caught).toBe(raw.extra!.pests);
      expect(step(raw, m)).toBe(10);
    });
  }
  it('mistakes lower the step a bit at a time', () => {
    let s = newPlay(P.medium, 42);
    s = digTap(digTap(s, false), false); // 2 misses
    for (let i = 0; i < DIG_TAPS; i++) s = digTap(s, true);
    s = sow(s, 1.0); // off-centre
    s = pourStop(pourStart(s, 0), (0.85 / WATER_RATE) * 1000); // too much water
    s = nextPhase(s, 4000);
    const [e, t] = carePerfect(s, 4000);
    const acc = stageAcc(e, t);
    expect(acc[0]).toBeCloseTo(4 / 6, 5);
    expect(acc[1]).toBeCloseTo(sowAcc(1, s.spec.sowOk), 5);
    expect(acc[2]).toBeCloseTo(0.5, 5);
    const raw = result(e, { t, elapsedMs: t, seconds: 120, timeUp: false });
    expect(raw.rawScore).toBe(Math.round(((acc[0] + acc[1] + acc[2] + 2) / 5) * 100));
    expect(step(raw)).toBeGreaterThanOrEqual(6);
    expect(step(raw)).toBeLessThan(10);
  });
  it('poor run: sloppy plant phase, then "ดูผล" at once → low step', () => {
    let s = newPlay(P.medium, 42);
    for (let i = 0; i < 6; i++) s = digTap(s, false);
    for (let i = 0; i < DIG_TAPS; i++) s = digTap(s, true);
    s = sow(s, 3);
    s = pourStop(pourStart(s, 0), 5000);
    s = nextPhase(s, 5000);
    const raw = result(s, { t: 5000, elapsedMs: 5000, seconds: 120, timeUp: false });
    expect(raw.extra!.stage_acc).toEqual([40, 0, 0, 0, 0]);
    expect(raw.rawScore).toBe(8);
    expect(raw.finishedLevels).toBe(3);
    expect(step(raw)).toBe(1);
  });
  it('time up mid-way: what was done still counts, time_up = 1', () => {
    let s = newPlay(P.hard, 42);
    for (let i = 0; i < DIG_TAPS; i++) s = digTap(s, true);
    s = sow(s, 0);
    s = pourStart(s, 1000); // still pouring when time runs out
    const raw = result(s, { t: 1000 + holdFor(s), elapsedMs: 120_000, seconds: 120, timeUp: true });
    expect(raw.extra).toMatchObject({ time_up: 1, timeLeft: 0, stage_acc: [100, 100, 100, 0, 0] });
    expect(raw.rawScore).toBe(60);
    expect(step(raw, 'hard')).toBe(6);
    const none = result(newPlay(P.hard, 1), { t: 0, elapsedMs: 120_000, seconds: 120, timeUp: true });
    expect(none.rawScore).toBe(0);
    expect(none.extra!.sow_dist).toBe(-1);
    expect(step(none, 'hard')).toBe(0);
  });
  it('timeLeft is reported with one decimal', () => {
    const raw = result(newPlay(P.easy, 1), { t: 0, elapsedMs: 33_333, seconds: 120, timeUp: false });
    expect(raw.extra!.timeLeft).toBe(86.7);
    expect(raw.durationMs).toBe(33_333);
  });
});

describe('design presets', () => {
  it('G3CottonPlant: watering, 2/5, gauge at 62 % in the medium band', () => {
    const s = designPlantPlay(P.medium);
    expect(s.stage).toBe(WATER);
    expect(stagesDone(s)).toBe(2);
    expect(levelAt(s, 0)).toBe(0.62);
    expect(canNext(s, 0)).toBe(true);
  });
  it('G3CottonCare: harvesting, 4/5, fluff 3, four open and two closed bolls, a worm and a weed', () => {
    const s = designCarePlay(P.medium);
    expect(s.stage).toBe(HARVEST);
    expect(stagesDone(s)).toBe(4);
    expect(s.fluff).toBe(3);
    expect(s.bolls.filter((b) => bollOpen(s, b, 0)).map((b) => b.slot)).toEqual([0, 1, 3, 5]);
    expect(visiblePests(s, 0).map((q) => q.kind).sort()).toEqual(['weed', 'worm']);
    expect(BOLL_AT).toHaveLength(BOLLS);
  });
});
