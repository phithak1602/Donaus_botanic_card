import type { StepFn } from './types';
import { stepPerLevel } from './engine';

/** Station 5 · rawScore = levels connected. 2 steps per level (5 levels = 10). */
export const pipes: StepFn = (raw, _mode, _params, rule) => {
  if (rule.type !== 'per_level') throw new Error('pipes needs a per_level rule');
  return stepPerLevel(raw.finishedLevels ?? raw.rawScore, rule.per_level);
};
