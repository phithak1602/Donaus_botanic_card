import type { StepFn } from './types';
import { stepCount } from './engine';

/** Fallback quiz · rawScore = correct answers. Step = count (scaled to 10 when max ≠ 10). */
export const fb_quiz: StepFn = (raw, _mode, _params, rule) => {
  if (rule.type !== 'count') throw new Error('fb_quiz needs a count rule');
  return stepCount(raw.rawScore, rule.max);
};
