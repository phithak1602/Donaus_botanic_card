import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { LotusPuzzleGame } from './LotusPuzzleGame';

const game: MiniGame = { id: 'lotuspuzzle', needs: [], mount: mountReact(LotusPuzzleGame) };
export default game;
