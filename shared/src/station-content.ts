import type { DifficultyParams, GameId, I18nText, Lang, MascotId, Mode } from './types';

export const STATION_CONTENT_LIMITS = { title: 20, rule: 24, tip: 40, house: 30, fact: 60 } as const;

export const STATION_RULES = 3;

export const STATION_NUMBER = '{{n}}';

export const STATION_PICTURES = [
  'fly',
  'ant',
  'bee',
  'worm',
  'bfly_orange',
  'bfly_blue',
  'bfly_pink',
  'bfly_yellow',
  'frog',
  'pitcher',
  'horsetail',
  'leaf',
  'fern',
  'orchid',
  'bromeliad',
  'cactus',
  'lilypad',
  'thanaka',
  'boll_open',
  'boll_closed',
  'rainleaf',
  'rock',
  'grasstree',
  'weed',
  'magnifier',
  'camera',
  'stopwatch',
  'sparkle',
  'pipe_corner',
  'basket',
  'bg_lily',
  'mascot_bua',
] as const;

export type StationPicture = (typeof STATION_PICTURES)[number];

export const isStationPicture = (v: string): v is StationPicture => STATION_PICTURES.some((p) => p === v);

export interface StationIntroRule {
  img: string;
  no: boolean;
  text: I18nText;
}

export interface StationIntro {
  title: I18nText;
  tip: I18nText;
  rules: StationIntroRule[];
}

export interface AdminStationContent {
  station_id: number;
  revision: number;
  updated_at: string | null;
  game: GameId;
  intro: StationIntro | null;
  house_name: Record<Lang, string>;
  mascot: MascotId;
  facts: Record<Lang, string[]>;
  season: { id: number; name_th: string; editable: boolean; has_card: boolean };
  preview: {
    mode: Mode;
    params: DifficultyParams;
    max_atk: number;
    plays_per_day: number;
    card_fact: Record<Lang, string>;
    fallback_lang: Lang;
  };
}

export interface AdminStationContentSave {
  revision: number;
  intro?: StationIntro | null;
  house_name?: Record<Lang, string>;
  mascot?: MascotId;
  facts?: Record<Lang, string[]>;
}

export interface StationImageUploaded {
  url: string;
}
