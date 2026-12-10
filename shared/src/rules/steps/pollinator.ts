import type { StepFn } from './types';
import { stepCount } from './engine';

/** Station 9 · rawScore = orchid flowers reached. Step = count (scaled to 10 when max ≠ 10). */
export const pollinator: StepFn = (raw, _mode, _params, rule) => {
  if (rule.type !== 'count') throw new Error('pollinator needs a count rule');
  return stepCount(raw.rawScore, rule.max);
};
