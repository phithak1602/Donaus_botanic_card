import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep, type Mode, type RawResult } from '@bcq/shared';
import {
  BAND,
  IDEAL,
  START_WATER,
  STEP_MS,
  advance,
  configFor,
  inBand,
  initState,
  isDay,
  percentInRange,
  phaseAt,
  rate,
  resultOf,
  rightSetting,
  setOpen,
  type CamConfig,
  type CamState,
} from './logic';

const D = DEFAULT_SETTINGS.difficulty.fb_camwater;
const MODES: Mode[] = ['easy', 'medium', 'hard'];
const stepFor = (raw: RawResult, mode: Mode) => computeStep('fb_camwater', raw, mode, DEFAULT_SETTINGS);

/** play the whole clock; `choose` picks open/closed each step (it sees what the player sees: day or night) */
function play(cfg: CamConfig, choose: (day: boolean, t: number, s: CamState) => boolean) {
  let s = initState();
  while (s.t + STEP_MS <= cfg.seconds * 1000) {
    s = setOpen(s, choose(isDay(cfg, s.t), s.t, s));
    s = advance(cfg, s, 0, STEP_MS).state;
  }
  return s;
}
/** a player who reacts `delayMs` after each change of day / night */
const reacting = (cfg: CamConfig, delayMs: number) => (_day: boolean, t: number, s: CamState) => (t < delayMs ? s.open : !isDay(cfg, t - delayMs));

describe('fb_camwater config + day/night', () => {
  it('reads the 3 modes from settings (cycle_s = one full day + night)', () => {
    expect(configFor(D.easy)).toEqual({ seconds: 60, cycleMs: 12000 });
    expect(configFor(D.medium)).toEqual({ seconds: 60, cycleMs: 9000 });
    expect(configFor(D.hard)).toEqual({ seconds: 60, cycleMs: 6000 });
    expect(configFor({}).cycleMs).toBe(9000);
  });
  it('starts as night falls, pores open, water at the healthy level', () => {
    const cfg = configFor(D.medium);
    expect(phaseAt(cfg, 0)).toBe(0.5);
    expect(isDay(cfg, 0)).toBe(false);
    expect(initState()).toMatchObject({ open: true, water: START_WATER, toggles: 0 });
    expect(inBand(START_WATER)).toBe(true);
  });
  it('night lasts half a cycle, then day, then night again', () => {
    const cfg = configFor(D.hard);
    expect(isDay(cfg, 2900)).toBe(false);
    expect(isDay(cfg, 3100)).toBe(true);
    expect(isDay(cfg, 5900)).toBe(true);
    expect(isDay(cfg, 6100)).toBe(false);
    expect(rightSetting(cfg, 100)).toBe(true);
    expect(rightSetting(cfg, 3100)).toBe(false);
  });
});

describe('fb_camwater water rules', () => {
  it('right setting goes back to the healthy level; day + open loses fastest; night + closed loses', () => {
    expect(rate(false, true, 50)).toBeGreaterThan(0);
    expect(rate(true, false, 50)).toBeGreaterThan(0);
    expect(rate(true, false, 70)).toBeLessThan(0);
    expect(rate(true, true, 60)).toBeLessThan(rate(false, false, 60));
    expect(rate(false, false, 60)).toBeLessThan(0);
    // reaching the healthy level exactly, never overshooting it
    const cfg = configFor(D.medium);
    let s: CamState = { ...initState(), water: IDEAL - 0.05 };
    s = advance(cfg, s, 0, STEP_MS * 3).state;
    expect(s.water).toBeCloseTo(IDEAL, 6);
  });
  it('counts time in the band, wrong-setting time and toggles; clamps 0..100', () => {
    const cfg = configFor(D.medium);
    let s = setOpen(initState(), false); // night + closed = wrong
    expect(s.toggles).toBe(1);
    expect(setOpen(s, false)).toBe(s);
    s = advance(cfg, s, 0, 4000).state;
    expect(s.wrongMs).toBeCloseTo(4000, -2);
    expect(s.water).toBeLessThan(BAND[0]);
    expect(s.inRangeMs).toBeLessThan(2000);
    s = advance(cfg, { ...s, water: 1 }, 0, 400).state;
    expect(s.water).toBe(0);
  });
  it('never simulates past the clock', () => {
    const cfg = configFor(D.easy);
    const s = advance(cfg, initState(), 0, 70_000).state;
    expect(s.t).toBeLessThanOrEqual(60_000 + 1e-6);
    expect(percentInRange(cfg, s)).toBeLessThanOrEqual(100);
  });
  it('is deterministic', () => {
    const cfg = configFor(D.hard);
    expect(play(cfg, reacting(cfg, 500))).toEqual(play(cfg, reacting(cfg, 500)));
  });
});

describe('fb_camwater result → step (shared in_range_ratio)', () => {
  for (const m of MODES) {
    it(`${m}: following night = open / day = closed within half a second → step 10`, () => {
      const cfg = configFor(D[m]);
      const s = play(cfg, reacting(cfg, 500));
      const raw = resultOf(cfg, s, 60000, true, {});
      expect(raw.rawScore).toBeGreaterThanOrEqual(95);
      expect(stepFor(raw, m)).toBe(10);
      expect(raw.extra).toMatchObject({ time_up: 1, cycle_s: cfg.cycleMs / 1000 });
    });
    it(`${m}: a slow player (1.5 s late) slips out of the band at each change → lower step`, () => {
      const cfg = configFor(D[m]);
      const at = (ms: number) => stepFor(resultOf(cfg, play(cfg, reacting(cfg, ms)), 60000, true, {}), m);
      expect(at(1500)).toBeLessThan(10);
      expect(at(1500)).toBeLessThanOrEqual(at(1200));
      expect(at(1200)).toBeGreaterThanOrEqual(9);
    });
    it(`${m}: never switching (always open / always closed) → low step`, () => {
      const cfg = configFor(D[m]);
      expect(stepFor(resultOf(cfg, play(cfg, () => true), 60000, true, {}), m)).toBeLessThanOrEqual(3);
      expect(stepFor(resultOf(cfg, play(cfg, () => false), 60000, true, {}), m)).toBeLessThanOrEqual(3);
    });
  }
  it('stopping early counts the rest of the clock as out of the band', () => {
    const cfg = configFor(D.medium);
    const s = advance(cfg, initState(), 0, 4400).state; // the first night, all in the band
    const raw = resultOf(cfg, s, 4400, false, {});
    expect(raw.rawScore).toBe(7);
    expect(stepFor(raw, 'medium')).toBe(1);
  });
  it('reports the mean water level', () => {
    const cfg = configFor(D.medium);
    const s = advance(cfg, initState(), 0, 3000).state;
    expect(resultOf(cfg, s, 3000, false, {}).extra!.avg_water).toBe(IDEAL);
  });
});
