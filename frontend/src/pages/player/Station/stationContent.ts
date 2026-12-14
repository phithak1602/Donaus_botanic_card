// Static per-game design content for Station and GameIntro (design/screens/GameIntro.dc.html `_vals().D`, Station.dc.html).
// Keyed by the station game id (stations.game_type), so a station that changes game shows that game's intro.
// Numbers inside the how-to-play tiles come from the run's difficulty params (settings.difficulty), never from here.
import type { DifficultyParams, GameId, MascotId, Mode } from '@bcq/shared';
import { IMG, type ImageName } from '@/assets/manifest';
import type { Capability } from '@/games/types';

export interface IntroRule {
  img: ImageName;
  /** i18n key; with `param` the key has {{n}} = params[param] */
  key: string;
  param?: string;
  /** red "don't" ring over the picture */
  no?: boolean;
}

export interface GameContent {
  /** prefix of the design keys gameintro_<s>_title / _tip */
  s: string;
  rules: [IntroRule, IntroRule, IntroRule];
  /** the design writes these games' time in minutes (lotus 3 min) */
  timeUnit: 's' | 'min';
  /** Station hero background */
  bg: ImageName;
  /** what the game needs when its module is not built yet (the module's own `needs` wins) */
  needs: Capability[];
  /** the station's own picture on the map popup while its plant card has no art yet (owner, 2026-12-08: the
   *  stations all showed the same pot) + the tint behind it */
  icon: ImageName;
  tint: string;
}

export const GAME_CONTENT: Partial<Record<GameId, GameContent>> = {
  pitcher: {
    s: 's1',
    rules: [{ img: 'fly', key: 'gameintro_s1_r1' }, { img: 'pitcher', key: 'gameintro_s1_r2' }, { img: 'bee', key: 'gameintro_s1_r3', no: true }],
    timeUnit: 's',
    bg: 'bg_greenhouse',
    needs: [],
    icon: 'pitcher',
    tint: '#DCEFD2',
  },
  leafseeker: {
    s: 's2',
    rules: [
      { img: 'horsetail', key: 'gameintro_s2_r1' },
      { img: 'magnifier', key: 'gameintro_s2_r2_n', param: 'bugs' },
      { img: 'stopwatch', key: 'gameintro_s2_r3_n', param: 'wrong_tap_penalty_s', no: true },
    ],
    timeUnit: 's',
    bg: 'bg_greenhouse',
    needs: ['webgl'],
    icon: 'horsetail',
    tint: '#CFE8C4',
  },
  cottoncatch: {
    s: 's3catch',
    rules: [
      { img: 'boll_open', key: 'gameintro_s3catch_r1' },
      { img: 'worm', key: 'gameintro_s3catch_r2', no: true },
      { img: 'boll_closed', key: 'gameintro_s3catch_r3', no: true },
    ],
    timeUnit: 's',
    bg: 'bg_cottonsoil',
    needs: [],
    icon: 'boll_open',
    tint: '#F3E2C4',
  },
  folkswipe: {
    s: 's4',
    rules: [
      { img: 'thanaka', key: 'gameintro_s4_r1' },
      { img: 'sparkle', key: 'gameintro_s4_r2' },
      { img: 'stopwatch', key: 'gameintro_s4_r3_n', param: 'items_for_max' },
    ],
    timeUnit: 's',
    bg: 'bg_greenhouse',
    needs: [],
    icon: 'thanaka',
    tint: '#F6E7B8',
  },
  pipes: {
    s: 's5',
    rules: [{ img: 'pipe_corner', key: 'gameintro_s5_r1' }, { img: 'rainleaf', key: 'gameintro_s5_r2' }, { img: 'bromeliad', key: 'gameintro_s5_r3' }],
    timeUnit: 's',
    bg: 'bg_rainforest',
    needs: [],
    icon: 'bromeliad',
    tint: '#F8D3C4',
  },
  lotuspuzzle: {
    s: 's6',
    rules: [{ img: 'bg_lily', key: 'gameintro_s6_r1' }, { img: 'sparkle', key: 'gameintro_s6_r2' }, { img: 'stopwatch', key: 'gameintro_s6_r3' }],
    timeUnit: 'min',
    bg: 'bg_lily',
    needs: [],
    icon: 'lilypad',
    tint: '#CDE7EE',
  },
  rootmaze: {
    s: 's7',
    rules: [{ img: 'cactus', key: 'gameintro_s7_r1' }, { img: 'rock', key: 'gameintro_s7_r2', no: true }, { img: 'rainleaf', key: 'gameintro_s7_r3' }],
    timeUnit: 's',
    bg: 'bg_nightdesert',
    needs: [],
    icon: 'cactus',
    tint: '#E9DDC2',
  },
  rainforest_ar: {
    s: 's8',
    rules: [{ img: 'camera', key: 'gameintro_s8_r1' }, { img: 'leaf', key: 'gameintro_s8_r2' }, { img: 'mascot_bua', key: 'gameintro_s8_r3' }],
    timeUnit: 's',
    bg: 'bg_rainforest',
    needs: ['camera', 'gyro'],
    icon: 'frog',
    tint: '#C9E6D6',
  },
  pollinator: {
    s: 's9',
    rules: [
      { img: 'bee', key: 'gameintro_s9_r1' },
      { img: 'orchid', key: 'gameintro_s9_r2_n', param: 'flowers' },
      { img: 'fern', key: 'gameintro_s9_r3', no: true },
    ],
    timeUnit: 's',
    bg: 'bg_orchid_house',
    needs: [],
    icon: 'orchid',
    tint: '#F1D6E6',
  },
  butterfly_ar: {
    s: 's10',
    rules: [{ img: 'camera', key: 'gameintro_s10_r1' }, { img: 'bfly_orange', key: 'gameintro_s10_r2' }, { img: 'bfly_blue', key: 'gameintro_s10_r3', no: true }],
    timeUnit: 's',
    bg: 'bg_pond',
    needs: ['camera', 'gyro'],
    icon: 'bfly_orange',
    tint: '#D6E4F4',
  },
};

/** content of a game; a game without design content (never a station game) uses the pollinator layout */
export const contentFor = (game: GameId): GameContent => GAME_CONTENT[game] ?? (GAME_CONTENT.pollinator as GameContent);

/** design tile colours (the "don't" tile is always pink) */
export const RULE_BG = ['#BFE3B4', '#E8C95A', '#E8B4C8'] as const;
export const RULE_NO_BG = '#F6C9BE';

/** mascot display names (alt text) — existing design keys */
export const MASCOT_NAME_KEY: Record<MascotId, string> = {
  pruk: 'common_pruk',
  chompu: 'common_chompoonut',
  kulab: 'runcomplete_kulab',
  cattleya: 'common_cattleya',
  bua: 'common_bua',
};

export const mascotImg = (m: MascotId) => IMG[`mascot_${m}` as ImageName];

type TFn = (key: string, opts?: Record<string, unknown>) => string;

/** "60 วิ" / "2 นาที" from params.seconds; null when the game has no time limit */
export function timeLabel(t: TFn, params: DifficultyParams, unit: 's' | 'min'): string | null {
  const s = Number(params.seconds);
  if (!Number.isFinite(s) || s <= 0) return null;
  return unit === 'min' && s % 60 === 0 ? t('station_time_min_n', { n: s / 60 }) : t('station_time_s_n', { n: s });
}

/** lives / hearts of the game (pollinator lives, root maze hearts), null = no life limit */
export function livesOf(params: DifficultyParams): number | null {
  const v = params.lives ?? params.hearts;
  return typeof v === 'number' ? v : null;
}

export const isMode = (m: unknown): m is Mode => m === 'easy' || m === 'medium' || m === 'hard';
