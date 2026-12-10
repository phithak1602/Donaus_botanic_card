import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { CottonGame } from './CottonGame';

const game: MiniGame = { id: 'cotton', needs: [], mount: mountReact(CottonGame) };
export default game;
