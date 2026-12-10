import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { PipesGame } from './PipesGame';

const game: MiniGame = { id: 'pipes', needs: [], mount: mountReact(PipesGame) };
export default game;
