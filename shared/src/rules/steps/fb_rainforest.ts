import type { StepFn } from './types';
import { stepCount } from './engine';

/** Fallback rainforest search · rawScore = items found. Step = count (scaled to 10 when max ≠ 10). */
export const fb_rainforest: StepFn = (raw, _mode, _params, rule) => {
  if (rule.type !== 'count') throw new Error('fb_rainforest needs a count rule');
  return stepCount(raw.rawScore, rule.max);
};
