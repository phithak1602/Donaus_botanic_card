import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { PitcherGame } from './PitcherGame';

const game: MiniGame = { id: 'pitcher', needs: [], mount: mountReact(PitcherGame) };
export default game;
