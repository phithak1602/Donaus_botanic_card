import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { PollinatorGame } from './PollinatorGame';

const game: MiniGame = { id: 'pollinator', needs: [], mount: mountReact(PollinatorGame) };
export default game;
