import type { CardKind, GameId, Mode, RawResult, Settings, Tier } from '../types';
import { atkFor } from './atk';
import { exploreGp, playGp } from './gp';
import { computeStep } from './steps';
import { tierForStep } from './tier';

export interface PlayOutcome {
  step: number;
  /** null for the heritage card of station 6 */
  atk: number | null;
  tier: Tier;
  /** GP this result is worth before the replay difference is applied */
  gpValue: number;
}

/**
 * Score one finished game exactly as the server does (also used by Game Lab).
 * kind = the card the station gives: hero, explorer or heritage (station 6).
 */
export function scorePlay(
  gameId: GameId,
  raw: RawResult,
  mode: Mode,
  kind: CardKind,
  s: Pick<Settings, 'step_rules' | 'difficulty' | 'atk_table' | 'step_to_tier' | 'gp_sources'>,
): PlayOutcome {
  const step = computeStep(gameId, raw, mode, s);
  const rowAtk = atkFor(step, mode, s.atk_table);
  if (kind === 'heritage') {
    return { step, atk: null, tier: 'heritage', gpValue: playGp(rowAtk, s.gp_sources, mode) };
  }
  const tier = tierForStep(step, s.step_to_tier);
  const gpValue = kind === 'explorer' ? exploreGp(rowAtk, s.gp_sources) : playGp(rowAtk, s.gp_sources, mode);
  return { step, atk: rowAtk, tier, gpValue };
}

/** A card is only ever upgraded: keep the higher ATK (or higher step for heritage cards). */
export function shouldUpgrade(
  current: { atk: number | null; step: number | null } | null,
  next: { atk: number | null; step: number },
): boolean {
  if (!current) return true;
  if (next.atk != null && current.atk != null) return next.atk > current.atk;
  return next.step > (current.step ?? -1);
}

export interface PlausibilityInput {
  gameId: GameId;
  step: number;
  durationMs: number;
  limitSeconds: number | null;
  maxTapsPerSecond?: number;
  rawScore: number;
  theoreticalMax?: number | null;
}

/**
 * Flags results that look impossible (docs/04 §10). Flagged plays still give the card and GP
 * but stay off the leaderboard until reviewed. Thresholds are deliberately loose.
 */
export function plausibilityFlags(i: PlausibilityInput): string[] {
  const flags: string[] = [];
  if (i.durationMs < 3000) flags.push('too_fast');
  else if (i.limitSeconds && i.step >= 8 && i.durationMs < i.limitSeconds * 1000 * 0.15) flags.push('too_fast');
  if (i.limitSeconds && i.durationMs > (i.limitSeconds + 60) * 1000 * 3) flags.push('too_long');
  if ((i.maxTapsPerSecond ?? 0) > 15) flags.push('tap_rate');
  if (i.theoreticalMax != null && i.rawScore > i.theoreticalMax) flags.push('over_max');
  return flags;
}
