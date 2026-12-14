import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { FbRainforestGame } from './FbRainforestGame';

const game: MiniGame = { id: 'fb_rainforest', needs: [], mount: mountReact(FbRainforestGame) };
export default game;
