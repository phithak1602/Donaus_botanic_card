import type { GameId, Mode, RawResult, Settings } from '../../types';
import type { StepFn } from './types';
import { pitcher } from './pitcher';
import { leafseeker } from './leafseeker';
import { cottoncatch } from './cottoncatch';
import { folkswipe } from './folkswipe';
import { pipes } from './pipes';
import { lotuspuzzle } from './lotuspuzzle';
import { rootmaze } from './rootmaze';
import { rainforest_ar } from './rainforest_ar';
import { pollinator } from './pollinator';
import { butterfly_ar } from './butterfly_ar';
import { explorer_lens } from './explorer_lens';
import { fb_quiz } from './fb_quiz';
import { fb_spotdiff } from './fb_spotdiff';
import { fb_frog } from './fb_frog';
import { fb_camwater } from './fb_camwater';
import { fb_rainforest } from './fb_rainforest';
import { fb_orchidmatch } from './fb_orchidmatch';
import { fb_lotusload } from './fb_lotusload';
import { fb_planthome } from './fb_planthome';

export const STEP_FNS: Record<GameId, StepFn> = {
  pitcher,
  leafseeker,
  cottoncatch,
  folkswipe,
  pipes,
  lotuspuzzle,
  rootmaze,
  rainforest_ar,
  pollinator,
  butterfly_ar,
  explorer_lens,
  fb_quiz,
  fb_spotdiff,
  fb_frog,
  fb_camwater,
  fb_rainforest,
  fb_orchidmatch,
  fb_lotusload,
  fb_planthome,
};

/** Raw result → step 0–10 with the game's rule and the mode's difficulty params from settings. */
export function computeStep(
  gameId: GameId,
  raw: RawResult,
  mode: Mode,
  settings: Pick<Settings, 'step_rules' | 'difficulty'>,
): number {
  const fn = STEP_FNS[gameId];
  if (!fn) throw new Error(`unknown game ${gameId}`);
  const rule = settings.step_rules[gameId];
  if (!rule) throw new Error(`settings.step_rules has no rule for ${gameId}`);
  const params = settings.difficulty[gameId]?.[mode] ?? {};
  return fn(raw, mode, params, rule);
}

export type { StepFn };
export * from './engine';
