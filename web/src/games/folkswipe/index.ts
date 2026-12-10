import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { FolkSwipeGame } from './FolkSwipeGame';

const game: MiniGame = { id: 'folkswipe', needs: [], mount: mountReact(FolkSwipeGame) };
export default game;
