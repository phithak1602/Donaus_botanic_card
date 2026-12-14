// gameId → lazy module (one chunk per game). A game that fails to load does not break the others.
import type { GameId } from '@bcq/shared';
import type { MiniGame } from './types';

const modules = import.meta.glob<{ default: MiniGame }>('./*/index.ts');

export function hasGame(id: string): id is GameId {
  return `./${id}/index.ts` in modules;
}

export async function loadGame(id: GameId): Promise<MiniGame> {
  const loader = modules[`./${id}/index.ts`];
  if (!loader) throw new Error(`GAME_NOT_BUILT:${id}`);
  return (await loader()).default;
}

export const builtGames = () =>
  Object.keys(modules)
    .map((k) => k.slice(2, -'/index.ts'.length))
    .filter((k) => !k.startsWith('_')) as GameId[];
