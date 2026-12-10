import type { StepFn } from './types';
import { paramNum, stepRatio } from './engine';

/** Fallback frog · rawScore = lily pads crossed. Step = round(raw ÷ difficulty param × 10). */
export const fb_frog: StepFn = (raw, _mode, params, rule) => {
  if (rule.type !== 'ratio_of_param') throw new Error('fb_frog needs a ratio_of_param rule');
  return stepRatio(raw.rawScore, paramNum(params, rule.param, 10));
};
