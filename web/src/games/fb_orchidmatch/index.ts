import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { FbOrchidMatchGame } from './FbOrchidMatchGame';

const game: MiniGame = { id: 'fb_orchidmatch', needs: [], mount: mountReact(FbOrchidMatchGame) };
export default game;
