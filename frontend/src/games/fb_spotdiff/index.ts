import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { FbSpotDiffGame } from './FbSpotDiffGame';

const game: MiniGame = { id: 'fb_spotdiff', needs: [], mount: mountReact(FbSpotDiffGame) };
export default game;
