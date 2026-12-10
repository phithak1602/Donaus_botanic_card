import type { StepFn } from './types';
import { stepInRange } from './engine';

/** Fallback CAM water · rawScore = percent of the time the water level stayed in the good band. */
export const fb_camwater: StepFn = (raw, _mode, _params, rule) => {
  if (rule.type !== 'in_range_ratio') throw new Error('fb_camwater needs an in_range_ratio rule');
  return stepInRange(raw.rawScore);
};
