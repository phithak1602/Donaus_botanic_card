import type { MiniGame } from '../types';
import { mountReact } from '../_shared/mountReact';
import { ExplorerLensGame } from './ExplorerLensGame';

// Camera and gyro are optional here: without the camera the game plays over the design's photo, without gyro the
// lens is aimed by dragging / arrow keys. The explorer has no playable fallback game (fb_quiz is not built and
// POST /explore/:spotId/plays takes explorer_lens only), so nothing is listed in `needs` (DECISIONS.md).
// The ExplorerAR page runs the walking detector itself (GameHost's autoWalkPause only covers camera/gyro needs).
const game: MiniGame = { id: 'explorer_lens', needs: [], mount: mountReact(ExplorerLensGame) };
export default game;
