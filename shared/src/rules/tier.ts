import type { RankedTier, StepToTier, Tier } from '../types';
import { clampStep } from './atk';

const ORDER: RankedTier[] = ['seedling', 'common', 'rare', 'epic', 'legend'];

/** Rarity from a step using settings.step_to_tier (0–4 seedling … 10 legend). */
export function tierForStep(step: number, map: StepToTier): RankedTier {
  const s = clampStep(step);
  for (const t of ORDER) {
    const r = map[t];
    if (r && s >= r[0] && s <= r[1]) return t;
  }
  throw new Error(`step_to_tier has no tier for step ${s}`);
}

/** Rarity is told apart by shape and count of symbols, not colour alone (docs/04 §2). */
export const TIER_SYMBOLS: Record<Tier, string> = {
  seedling: '●',
  common: '●●',
  rare: '◆◆◆',
  epic: '★★★★',
  legend: '✦✦✦✦✦',
  heritage: '✿',
};

export function tierRank(t: Tier): number {
  return t === 'heritage' ? -1 : ORDER.indexOf(t);
}
