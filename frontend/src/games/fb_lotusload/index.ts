import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { FbLotusLoadGame } from './FbLotusLoadGame';

const game: MiniGame = { id: 'fb_lotusload', needs: [], mount: mountReact(FbLotusLoadGame) };
export default game;
