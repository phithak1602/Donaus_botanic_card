import type { StepFn } from './types';
import { extraNum, paramNum, stepMovesTime } from './engine';

/**
 * Fallback memory match · extra: pairsFound, flips (cards turned), seconds.
 * Par flips = pairs × 3 and par time = 75 % of the time limit unless step_rules sets par_moves/par_seconds.
 */
export const fb_orchidmatch: StepFn = (raw, _mode, params, rule) => {
  if (rule.type !== 'moves_time') throw new Error('fb_orchidmatch needs a moves_time rule');
  const pairs = paramNum(params, 'pairs', 6);
  const limit = paramNum(params, 'seconds', 60);
  const found = extraNum(raw, 'pairsFound', raw.rawScore);
  return stepMovesTime({
    solved: found >= pairs,
    moves: extraNum(raw, 'flips'),
    seconds: extraNum(raw, 'seconds', raw.durationMs / 1000),
    parMoves: rule.par_moves?.[String(pairs)] ?? pairs * 3,
    parSeconds: rule.par_seconds ?? limit * 0.75,
    progress: pairs > 0 ? found / pairs : 0,
  });
};
