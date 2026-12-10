import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { RainforestArGame } from './RainforestArGame';

// camera + gyro: GameHost checks them before mounting (missing → onFallback → FallbackNotice → fb_rainforest)
const game: MiniGame = { id: 'rainforest_ar', needs: ['camera', 'gyro'], mount: mountReact(RainforestArGame) };
export default game;
