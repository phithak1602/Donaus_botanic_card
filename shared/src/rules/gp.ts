import type { GpSources, Mode, Settings } from '../types';
import { atkFor } from './atk';

/** GP is always rounded down (docs/04 §5). */
export const floorGp = (n: number) => Math.floor(n);

export const roundTens = (n: number) => Math.round(n / 10) * 10;

/**
 * GP from a station game = ATK ÷ play_divisor_<mode>, rounded to the nearest ten.
 * Without that key: ATK ÷ play_divisor, rounded down.
 */
export function playGp(atk: number, gp: GpSources, mode?: Mode): number {
  const divisor = mode ? gp[`play_divisor_${mode}`] : undefined;
  if (divisor !== undefined && divisor >= 1) return roundTens(atk / divisor);
  return floorGp(atk / gp.play_divisor);
}

/** Station 6 gives a heritage card with no ATK, but its GP is a station game's GP for the ATK of the mode row. */
export function heritageStationGp(step: number, mode: Mode, s: Pick<Settings, 'atk_table' | 'gp_sources'>): number {
  return playGp(atkFor(step, mode, s.atk_table), s.gp_sources, mode);
}

/** Explorer card GP = ATK ÷ explore_divisor, capped per card. */
export function exploreGp(atk: number, gp: GpSources): number {
  return Math.min(gp.explore_cap, floorGp(atk / gp.explore_divisor));
}

/**
 * Explorer card replays pay only the difference over the best result so far (docs/04 §4).
 * Station game replays pay full GP and do not use this.
 * Returns the GP to add now (never negative).
 */
export function replayDelta(newGp: number, bestGpSoFar: number): number {
  return Math.max(0, newGp - Math.max(0, bestGpSoFar));
}

/** Apply an optional cap: `already` = GP from this source so far in the scope (run/day). */
export function capped(amount: number, already: number, cap: number | null | undefined): number {
  if (cap == null) return Math.max(0, amount);
  return Math.max(0, Math.min(amount, cap - already));
}

/** Duel win GP: +duel_win per win, at most duel_daily_cap per Bangkok day, bots give nothing. */
export function duelWinGp(earnedToday: number, vsBot: boolean, gp: GpSources): number {
  if (vsBot) return 0;
  return capped(gp.duel_win, earnedToday, gp.duel_daily_cap);
}

export interface RunBonusInput {
  stationsPassed: number;
  totalStations: number;
  /** best step of each station in the run (only stations played) */
  stationSteps: number[];
  /** distinct card species collected in the season */
  speciesCollected: number;
  speciesInSeason: number;
  alreadyAwarded: { complete: boolean; perfect: boolean; set: boolean };
}

/** End-of-run bonuses (+200 all 10 stations, +300 step 10 everywhere, +100 all 25 species). */
export function runBonuses(input: RunBonusInput, gp: GpSources) {
  const out: { reason: 'complete_bonus' | 'perfect_bonus' | 'set_bonus'; delta: number }[] = [];
  const complete = input.stationsPassed >= input.totalStations;
  if (complete && !input.alreadyAwarded.complete) out.push({ reason: 'complete_bonus', delta: gp.complete_bonus });
  const perfect =
    complete && input.stationSteps.length >= input.totalStations && input.stationSteps.every((s) => s >= 10);
  if (perfect && !input.alreadyAwarded.perfect) out.push({ reason: 'perfect_bonus', delta: gp.perfect_bonus });
  if (input.speciesCollected >= input.speciesInSeason && !input.alreadyAwarded.set)
    out.push({ reason: 'set_bonus', delta: gp.set_bonus });
  return out;
}

export interface ExpectedRunInput {
  mode: Mode;
  step: number;
  stations: number; // 10, one of them is the heritage station 6
  explorerCards: number;
  explorerStep: number;
  quizCorrect: number;
  signsScanned: number;
  allTen: boolean;
  setBonus: boolean;
}

/** GP for a whole run under the GDD v0.3 §6 assumptions (used as a test oracle). */
export function expectedRunGp(i: ExpectedRunInput, s: Pick<Settings, 'atk_table' | 'gp_sources'>): number {
  const g = s.gp_sources;
  const atk = atkFor(i.step, i.mode, s.atk_table);
  let total = 0;
  total += i.stations * g.checkin;
  total += i.stations * playGp(atk, g, i.mode); // 9 hero stations + heritage station 6 (same formula)
  total += i.explorerCards * exploreGp(atkFor(i.explorerStep, i.mode, s.atk_table), g);
  total += i.quizCorrect * g.quiz;
  total += i.signsScanned * g.scan;
  if (i.allTen) total += g.complete_bonus;
  if (i.allTen && i.step >= 10) total += g.perfect_bonus;
  if (i.setBonus) total += g.set_bonus;
  return total;
}
