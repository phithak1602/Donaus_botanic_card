import type { StepFn } from './types';
import { stepRatio } from './engine';

/** Station 4 · rawScore = correct swipes. Step = round(correct ÷ of × 10). */
export const folkswipe: StepFn = (raw, _mode, _params, rule) => {
  if (rule.type !== 'ratio') throw new Error('folkswipe needs a ratio rule');
  return stepRatio(raw.rawScore, rule.of);
};
