import type { DifficultyParams, Mode, RawResult, StepRule } from '../../types';
import { clampStep } from '../atk';

/**
 * Generic step formulas. Every number comes from settings.step_rules / settings.difficulty (⚙).
 * Each game file in this folder documents what its RawResult means and picks one of these.
 */

const num = (v: unknown, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

export function stepThresholds(raw: number, rule: Extract<StepRule, { type: 'thresholds' }>, mode: Mode): number {
  const list = rule.thresholds[mode] ?? [];
  let s = 0;
  for (const need of list) if (raw >= need) s++;
  return clampStep(s);
}

/** "step = number found (0–10)" scaled when max ≠ 10. */
export function stepCount(raw: number, max: number): number {
  if (max <= 0) return 0;
  return clampStep(Math.floor((Math.max(0, raw) * 10) / max));
}

/** step = round(correct ÷ of × 10) */
export function stepRatio(raw: number, of: number): number {
  if (of <= 0) return 0;
  return clampStep(Math.round((Math.max(0, raw) / of) * 10));
}

export function stepPerLevel(levels: number, perLevel: number): number {
  return clampStep(Math.max(0, levels) * perLevel);
}

/** accuracy given as percent 0–100 (mean of the stage accuracies) */
export function stepAccuracy(percent: number): number {
  return clampStep(Math.round(Math.max(0, Math.min(100, percent)) / 10));
}

/**
 * Sliding/memory puzzles: solved → 10 minus penalties for moves over par and time over par (never below 5);
 * not solved → up to 4 by how much is in place.
 * moves over par: −1 per started 25 % of par; seconds over par: −1 per started 20 % of par.
 */
export function stepMovesTime(opts: {
  solved: boolean;
  moves: number;
  seconds: number;
  parMoves: number;
  parSeconds: number;
  progress: number; // 0..1 how much is in place / found
}): number {
  if (!opts.solved) return clampStep(Math.floor(Math.max(0, Math.min(1, opts.progress)) * 4));
  let s = 10;
  if (opts.parMoves > 0 && opts.moves > opts.parMoves) s -= Math.ceil((opts.moves - opts.parMoves) / (opts.parMoves * 0.25));
  if (opts.parSeconds > 0 && opts.seconds > opts.parSeconds)
    s -= Math.ceil((opts.seconds - opts.parSeconds) / (opts.parSeconds * 0.2));
  return clampStep(Math.max(5, s));
}

/** Root maze: levels share, and hearts/time left only count for the share of levels cleared. */
export function stepLevelsHeartsTime(opts: {
  levels: number;
  totalLevels: number;
  hearts: number;
  maxHearts: number;
  timeLeft: number;
  totalTime: number;
  weights: { levels: number; hearts: number; time: number };
}): number {
  const L = opts.totalLevels > 0 ? Math.min(1, Math.max(0, opts.levels) / opts.totalLevels) : 0;
  const H = opts.maxHearts > 0 ? Math.min(1, Math.max(0, opts.hearts) / opts.maxHearts) : 0;
  const T = opts.totalTime > 0 ? Math.min(1, Math.max(0, opts.timeLeft) / opts.totalTime) : 0;
  const w = opts.weights;
  return clampStep(L * w.levels + L * (H * w.hearts + T * w.time));
}

/** Explorer lens: mean of per-shot scores (0..1, stillness × framing). */
export function stepSteadiness(shots: number[], expectedShots: number): number {
  if (expectedShots <= 0) return 0;
  const padded = [...shots.slice(0, expectedShots)];
  while (padded.length < expectedShots) padded.push(0);
  const mean = padded.reduce((n, x) => n + Math.max(0, Math.min(1, x)), 0) / expectedShots;
  return clampStep(Math.round(mean * 10));
}

/** CAM water: percent of the time the water level stayed in the good band. */
export function stepInRange(percent: number): number {
  return clampStep(Math.round(Math.max(0, Math.min(100, percent)) / 10));
}

export const extraNum = (r: RawResult, k: string, d = 0) => num(r.extra?.[k], d);
export const paramNum = (p: DifficultyParams, k: string, d = 0) => num(p?.[k], d);
