import type { StepFn } from './types';
import { paramNum, stepRatio } from './engine';

/** Fallback lotus load · rawScore = items placed without sinking. Step = round(raw ÷ difficulty param × 10). */
export const fb_lotusload: StepFn = (raw, _mode, params, rule) => {
  if (rule.type !== 'ratio_of_param') throw new Error('fb_lotusload needs a ratio_of_param rule');
  return stepRatio(raw.rawScore, paramNum(params, rule.param, 10));
};
