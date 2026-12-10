import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { LeafSeekerGame } from './LeafSeekerGame';

// three.js is imported by ./scene with import() inside the component: it loads only when this game is played.
// No WebGL → the host sends the player to the station's fallback game (docs/05).
const game: MiniGame = { id: 'leafseeker', needs: ['webgl'], mount: mountReact(LeafSeekerGame) };
export default game;
