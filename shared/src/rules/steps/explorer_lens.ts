import type { StepFn } from './types';
import { stepSteadiness } from './engine';

/** Explorer lens · extra.shots = score of each shot 0..1 (steadiness × framing). */
export const explorer_lens: StepFn = (raw, _mode, _params, rule) => {
  if (rule.type !== 'steadiness') throw new Error('explorer_lens needs a steadiness rule');
  const shots = Array.isArray(raw.extra?.shots) ? (raw.extra!.shots as number[]) : [];
  return stepSteadiness(shots, rule.shots);
};
