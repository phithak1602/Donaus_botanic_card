import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { RootMazeGame } from './RootMazeGame';

const game: MiniGame = { id: 'rootmaze', needs: [], mount: mountReact(RootMazeGame) };
export default game;
