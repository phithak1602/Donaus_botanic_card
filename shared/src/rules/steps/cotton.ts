import type { StepFn } from './types';
import { stepAccuracy } from './engine';

/** Station 3 · rawScore = mean accuracy of all stages in percent (0–100). Every mode can reach 10 (v0.3). */
export const cotton: StepFn = (raw, _mode, _params, rule) => {
  if (rule.type !== 'accuracy') throw new Error('cotton needs an accuracy rule');
  return stepAccuracy(raw.rawScore);
};
