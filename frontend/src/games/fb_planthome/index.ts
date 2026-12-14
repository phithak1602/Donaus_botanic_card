import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { FbPlantHomeGame } from './FbPlantHomeGame';

const game: MiniGame = { id: 'fb_planthome', needs: [], mount: mountReact(FbPlantHomeGame) };
export default game;
