import type { DifficultyParams, Mode, RawResult, StepRule } from '../../types';

export type StepFn = (raw: RawResult, mode: Mode, params: DifficultyParams, rule: StepRule) => number;
