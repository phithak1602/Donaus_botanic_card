import type { StepFn } from './types';
import { extraNum, paramNum, stepLevelsHeartsTime } from './engine';

/** Station 7 · rawScore/finishedLevels = levels reached water, livesLeft = hearts, extra.timeLeft = seconds left. */
export const rootmaze: StepFn = (raw, _mode, params, rule) => {
  if (rule.type !== 'levels_hearts_time') throw new Error('rootmaze needs a levels_hearts_time rule');
  return stepLevelsHeartsTime({
    levels: raw.finishedLevels ?? raw.rawScore,
    totalLevels: paramNum(params, 'levels', 3),
    hearts: raw.livesLeft ?? 0,
    maxHearts: paramNum(params, 'hearts', 3),
    timeLeft: extraNum(raw, 'timeLeft'),
    totalTime: paramNum(params, 'seconds', 60),
    weights: rule.weights,
  });
};
