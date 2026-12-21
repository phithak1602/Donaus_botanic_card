import type { GameId } from '@bcq/shared';
import { IMG, type ImageName } from '@/assets/manifest';

const PICTURE: Record<GameId, ImageName> = {
  pitcher: 'pitcher',
  leafseeker: 'magnifier',
  cottoncatch: 'boll_open',
  folkswipe: 'thanaka',
  pipes: 'pipe_corner',
  lotuspuzzle: 'lilypad',
  rootmaze: 'worm',
  rainforest_ar: 'fern',
  pollinator: 'bee',
  butterfly_ar: 'bfly_orange',
  explorer_lens: 'magnifier',
  fb_quiz: 'leaf',
  fb_spotdiff: 'magnifier',
  fb_frog: 'frog',
  fb_camwater: 'pot',
  fb_rainforest: 'fern',
  fb_orchidmatch: 'orchid',
  fb_lotusload: 'lilypad',
  fb_planthome: 'pot',
};

export const gamePicture = (game: GameId): string => IMG[PICTURE[game] ?? 'leaf'];
