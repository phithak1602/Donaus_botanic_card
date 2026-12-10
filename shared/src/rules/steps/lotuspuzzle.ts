import type { StepFn } from './types';
import { extraNum, paramNum, stepMovesTime } from './engine';

/**
 * Station 6 · extra: solved (0/1), moves, seconds, correct (tiles in place 0..1).
 * Par moves per grid size and par seconds come from settings.step_rules.lotuspuzzle.
 */
export const lotuspuzzle: StepFn = (raw, _mode, params, rule) => {
  if (rule.type !== 'moves_time') throw new Error('lotuspuzzle needs a moves_time rule');
  const grid = String(paramNum(params, 'grid', 3));
  return stepMovesTime({
    solved: extraNum(raw, 'solved') >= 1,
    moves: extraNum(raw, 'moves'),
    seconds: extraNum(raw, 'seconds', raw.durationMs / 1000),
    parMoves: rule.par_moves?.[grid] ?? 0,
    parSeconds: rule.par_seconds ?? 0,
    progress: extraNum(raw, 'correct'),
  });
};
