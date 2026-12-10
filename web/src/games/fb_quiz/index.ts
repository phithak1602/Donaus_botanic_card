import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { FbQuizGame } from './FbQuizGame';

const game: MiniGame = { id: 'fb_quiz', needs: [], mount: mountReact(FbQuizGame) };
export default game;
