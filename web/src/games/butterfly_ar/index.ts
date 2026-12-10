import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { ButterflyArGame } from './ButterflyArGame';

// camera + gyro: GameHost checks them before mounting (missing → onFallback → FallbackNotice → fb_frog)
const game: MiniGame = { id: 'butterfly_ar', needs: ['camera', 'gyro'], mount: mountReact(ButterflyArGame) };
export default game;
