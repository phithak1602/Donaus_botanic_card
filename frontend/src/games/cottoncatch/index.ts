import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { CottonCatchGame } from './CottonCatchGame';

const game: MiniGame = { id: 'cottoncatch', needs: [], mount: mountReact(CottonCatchGame) };
export default game;
