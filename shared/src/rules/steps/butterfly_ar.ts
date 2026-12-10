import type { StepFn } from './types';
import { stepCount } from './engine';

/** Station 10 · rawScore = butterflies of the right colour caught. Step = count (scaled to 10 when max ≠ 10). */
export const butterfly_ar: StepFn = (raw, _mode, _params, rule) => {
  if (rule.type !== 'count') throw new Error('butterfly_ar needs a count rule');
  return stepCount(raw.rawScore, rule.max);
};
