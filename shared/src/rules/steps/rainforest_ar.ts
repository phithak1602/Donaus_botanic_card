import type { StepFn } from './types';
import { stepCount } from './engine';

/** Station 8 · rawScore = pieces collected (decoys already subtracted). Step = count (scaled to 10 when max ≠ 10). */
export const rainforest_ar: StepFn = (raw, _mode, _params, rule) => {
  if (rule.type !== 'count') throw new Error('rainforest_ar needs a count rule');
  return stepCount(raw.rawScore, rule.max);
};
