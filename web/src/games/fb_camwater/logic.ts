// Fallback for station 7 · เก็บน้ำให้ถังทอง (design/screens/FBCamWater.dc.html): pure rules (no DOM).
//
// The golden barrel cactus is a CAM plant: it opens its pores (stomata) at night and keeps them closed by day.
// Day and night take turns (one full day + night = cycle_s seconds); the player switches the pores open / closed.
//   right setting (night + open, day + closed) → the water in the plant goes back toward the healthy level
//   day + open   → it loses water fast (the sun dries it out)
//   night + closed → it loses water (no night breathing: it lives on its store)
// rawScore = percent of the game time (the full clock, also when the player stops early) the water level stayed in
// the good band (shared/src/rules/steps/fb_camwater.ts: step = round(percent ÷ 10)).
// Fixed time step, so the same toggles at the same times always give the same result.
import type { DifficultyParams, RawResult } from '@bcq/shared';
import { num } from '../_shared/rng';

export const STEP_MS = 1000 / 60;
/** good band of the water level (%) and the healthy level the right setting goes back to */
export const BAND: [number, number] = [45, 80];
export const IDEAL = 62;
export const START_WATER = 62;
/** % per second */
export const RATE_GOOD = 12;
export const RATE_DAY_OPEN = 18;
export const RATE_NIGHT_CLOSED = 14;
/** the game starts as night falls, pores open (the design state) */
export const START_PHASE = 0.5;

export interface CamConfig {
  seconds: number;
  /** one full day + night (ms) */
  cycleMs: number;
}

export function configFor(params: DifficultyParams): CamConfig {
  const p = (params ?? {}) as Record<string, unknown>;
  return { seconds: num(p.seconds, 60), cycleMs: Math.max(1000, num(p.cycle_s, 9) * 1000) };
}

/** position in the day: 0..0.5 day, 0.5..1 night */
export const phaseAt = (cfg: CamConfig, t: number) => (((t / cfg.cycleMs + START_PHASE) % 1) + 1) % 1;
export const isDay = (cfg: CamConfig, t: number) => phaseAt(cfg, t) < 0.5;
export const inBand = (w: number) => w >= BAND[0] && w <= BAND[1];
/** the CAM rule: open at night, closed by day */
export const rightSetting = (cfg: CamConfig, t: number) => !isDay(cfg, t);

export interface CamState {
  t: number;
  water: number;
  open: boolean;
  inRangeMs: number;
  /** time with the wrong setting */
  wrongMs: number;
  /** sum of water × ms (for the mean level) */
  waterMs: number;
  toggles: number;
}

export const initState = (): CamState => ({ t: 0, water: START_WATER, open: true, inRangeMs: 0, wrongMs: 0, waterMs: 0, toggles: 0 });

export function setOpen(s: CamState, open: boolean): CamState {
  if (s.open === open) return s;
  return { ...s, open, toggles: s.toggles + 1 };
}

/** water change per second for a setting */
export function rate(day: boolean, open: boolean, water: number): number {
  if (day && open) return -RATE_DAY_OPEN;
  if (!day && !open) return -RATE_NIGHT_CLOSED;
  if (water < IDEAL) return Math.min(RATE_GOOD, ((IDEAL - water) * 1000) / STEP_MS);
  return -Math.min(RATE_GOOD, ((water - IDEAL) * 1000) / STEP_MS);
}

function step(cfg: CamConfig, s: CamState): CamState {
  const day = isDay(cfg, s.t);
  const water = Math.max(0, Math.min(100, s.water + (rate(day, s.open, s.water) * STEP_MS) / 1000));
  return {
    ...s,
    t: s.t + STEP_MS,
    water,
    inRangeMs: s.inRangeMs + (inBand(water) ? STEP_MS : 0),
    wrongMs: s.wrongMs + (s.open === rightSetting(cfg, s.t) ? 0 : STEP_MS),
    waterMs: s.waterMs + water * STEP_MS,
  };
}

/** Advance by dtMs in fixed steps (never past the end of the clock); the remainder is carried. */
export function advance(cfg: CamConfig, s0: CamState, carryMs: number, dtMs: number) {
  let s = s0;
  let acc = carryMs + Math.max(0, dtMs);
  const end = cfg.seconds * 1000;
  while (acc >= STEP_MS && s.t + STEP_MS <= end + 1e-6) {
    s = step(cfg, s);
    acc -= STEP_MS;
  }
  return { state: s, carryMs: acc };
}

/** percent of the whole game time in the good band (0..100) */
export const percentInRange = (cfg: CamConfig, s: CamState) => Math.round(Math.min(100, (100 * s.inRangeMs) / (cfg.seconds * 1000)));

export function resultOf(cfg: CamConfig, s: CamState, durationMs: number, timeUp: boolean, events: RawResult['events']): RawResult {
  return {
    rawScore: percentInRange(cfg, s),
    durationMs: Math.round(durationMs),
    events,
    extra: {
      in_range_ms: Math.round(s.inRangeMs),
      wrong_ms: Math.round(s.wrongMs),
      avg_water: s.t > 0 ? Math.round(s.waterMs / s.t) : Math.round(s.water),
      toggles: s.toggles,
      cycle_s: cfg.cycleMs / 1000,
      time_up: timeUp ? 1 : 0,
    },
  };
}

/** design screenshot: night, pores open, water 64 % in the HUD, 0:40 (the gauge and sun are CSS animations) */
export const DESIGN = { water: 64, clock: 40, open: true, day: false };
