import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { FbFrogGame } from './FbFrogGame';

const game: MiniGame = { id: 'fb_frog', needs: [], mount: mountReact(FbFrogGame) };
export default game;
