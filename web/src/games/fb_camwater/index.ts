import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { FbCamWaterGame } from './FbCamWaterGame';

const game: MiniGame = { id: 'fb_camwater', needs: [], mount: mountReact(FbCamWaterGame) };
export default game;
