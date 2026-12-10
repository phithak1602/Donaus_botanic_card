import type { StepFn } from './types';
import { paramNum, stepRatio } from './engine';

/** Fallback spot the difference · rawScore = differences found. Step = round(raw ÷ difficulty param × 10). */
export const fb_spotdiff: StepFn = (raw, _mode, params, rule) => {
  if (rule.type !== 'ratio_of_param') throw new Error('fb_spotdiff needs a ratio_of_param rule');
  return stepRatio(raw.rawScore, paramNum(params, rule.param, 10));
};
