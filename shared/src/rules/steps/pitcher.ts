import type { StepFn } from './types';
import { stepThresholds } from './engine';

/** Station 1 · rawScore = points (combo included). Step = how many settings thresholds were reached. */
export const pitcher: StepFn = (raw, mode, _params, rule) => {
  if (rule.type !== 'thresholds') throw new Error('pitcher needs a thresholds rule');
  return stepThresholds(raw.rawScore, rule, mode);
};
