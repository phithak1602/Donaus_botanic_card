import type { StepFn } from './types';
import { stepThresholds } from './engine';

export const cottoncatch: StepFn = (raw, mode, _params, rule) => {
  if (rule.type !== 'thresholds') throw new Error('cottoncatch needs a thresholds rule');
  return stepThresholds(raw.rawScore, rule, mode);
};
