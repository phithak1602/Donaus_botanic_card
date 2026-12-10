import type { StepFn } from './types';
import { stepCount } from './engine';

/** Station 2 · rawScore = camouflaged bugs found. Step = count (scaled to 10 when max ≠ 10). */
export const leafseeker: StepFn = (raw, _mode, _params, rule) => {
  if (rule.type !== 'count') throw new Error('leafseeker needs a count rule');
  return stepCount(raw.rawScore, rule.max);
};
