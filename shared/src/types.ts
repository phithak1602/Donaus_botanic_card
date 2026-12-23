// Shared types used by the web app, the Game Lab and the API.
// Business numbers never live here: they come from the `settings` table (see Settings below).
import type { PlayZone } from './rules/zone';

export const MODES = ['easy', 'medium', 'hard'] as const;
export type Mode = (typeof MODES)[number];

export const LANGS = ['th', 'en', 'zh'] as const;
export type Lang = (typeof LANGS)[number];

export const TIERS = ['seedling', 'common', 'rare', 'epic', 'legend', 'heritage'] as const;
export type Tier = (typeof TIERS)[number];
export type RankedTier = Exclude<Tier, 'heritage'>;

export const ELEMENTS = ['forest', 'water', 'dry'] as const;
export type Element = (typeof ELEMENTS)[number];

export type CardKind = 'hero' | 'explorer' | 'knowledge' | 'heritage' | 'secret';
export type MascotId = 'pruk' | 'chompu' | 'kulab' | 'cattleya' | 'bua';
export type OrderKind = 'solo' | 'team' | 'school';
export type AgeGroup = 'adult' | 'under15';

export const STATION_GAMES = [
  'pitcher',
  'leafseeker',
  'cottoncatch',
  'folkswipe',
  'pipes',
  'lotuspuzzle',
  'rootmaze',
  'rainforest_ar',
  'pollinator',
  'butterfly_ar',
] as const;
export const FALLBACK_GAMES = [
  'fb_quiz',
  'fb_spotdiff',
  'fb_frog',
  'fb_camwater',
  'fb_rainforest',
  'fb_orchidmatch',
  'fb_lotusload',
  'fb_planthome',
] as const;
export const GAME_IDS = [...STATION_GAMES, 'explorer_lens', ...FALLBACK_GAMES] as const;
export type GameId = (typeof GAME_IDS)[number];

/** Raw result a mini game reports through onEnd(). The server turns it into a step 0–10. */
export interface RawResult {
  rawScore: number;
  durationMs: number;
  events?: CompactEventLog;
  finishedLevels?: number;
  livesLeft?: number;
  /** extra per-game numbers (e.g. moves, hearts, accuracy per stage) */
  extra?: Record<string, number | number[]>;
}

/** Short event digest for plausibility checks (no full replay). */
export interface CompactEventLog {
  taps?: number;
  hits?: number;
  misses?: number;
  maxTapsPerSecond?: number;
  [k: string]: number | undefined;
}

// ------------------------------------------------------------------ settings (shape of rows in `settings`)

export interface AtkTable {
  steps: string[];
  easy: number[];
  medium: number[];
  hard: number[];
}

export type StepToTier = Record<RankedTier, [number, number]>;

export interface GpSources {
  checkin: number;
  play_divisor: number;
  explore_divisor: number;
  explore_cap: number;
  quiz: number;
  scan: number;
  complete_bonus: number;
  set_bonus: number;
  perfect_bonus: number;
  duel_win: number;
  duel_daily_cap: number;
  /** optional caps (GDD table, defaults derived when absent) */
  [k: string]: number;
}

export interface GpRate {
  gp: number;
  baht: number;
}

export interface RedeemSettings {
  min_gp: number;
  step_gp: number;
  max_bill_pct: number;
  token_minutes: number;
}

export interface DuelSettings {
  turns: number;
  wins_needed: number;
  pick_seconds: number;
  habitat_bonus: boolean;
  bonus_pct: number;
  match_atk_band_pct: number;
  borrowed_atk: number;
  disconnect_turn_seconds: number;
}

export interface Prices {
  solo_adult: number;
  solo_child: number;
  team: number;
  school: number;
}

export interface GroupSizes {
  team: { min: number; max: number | null };
  school: { min: number; max: number | null };
}

export interface ParkHours {
  open: string;
  close: string;
  /** true (default since 1.0.7): open 24 hours, no closing check; runs and group codes last until midnight
   *  (Asia/Bangkok). false: purchases stop at `close` and runs expire then. open/close stay for turning it back. */
  always_open?: boolean;
}

export interface LanguageSettings {
  enabled: Lang[];
  default: Lang;
  /** language for keys missing in the page language */
  fallback: Lang;
  /** true: first visit follows the device language (when enabled); false/absent: `default` (a player's pick always wins) */
  auto_detect?: boolean;
}

export type DifficultyParams = Record<string, number | string | boolean | null>;
export type DifficultyTable = Record<string, Record<Mode, DifficultyParams>>;

export type StepRule =
  | { type: 'thresholds'; thresholds: Record<Mode, number[]>; note?: string }
  | { type: 'count'; max: number }
  | { type: 'ratio'; of: number }
  | { type: 'ratio_of_param'; param: string }
  | { type: 'per_level'; per_level: number }
  | { type: 'accuracy'; note?: string }
  | { type: 'moves_time'; par_moves?: Record<string, number>; par_seconds?: number }
  | { type: 'levels_hearts_time'; weights: { levels: number; hearts: number; time: number } }
  | { type: 'steadiness'; shots: number }
  | { type: 'in_range_ratio' };

export type StepRules = Record<string, StepRule>;

export interface RankPrize {
  board: string;
  ranks: string;
  gp: number;
  item?: string;
}

export interface Settings {
  timezone: string;
  max_players_per_phone: number;
  park_hours: ParkHours;
  prices: Prices;
  group_sizes: GroupSizes;
  atk_table: AtkTable;
  step_to_tier: StepToTier;
  gp_sources: GpSources;
  gp_rate: GpRate;
  redeem: RedeemSettings;
  discount?: { enabled: boolean };
  tree_exchange?: TreeExchangeSetting;
  gp_expiry: { rule: string };
  replays_per_day: number;
  checkin_token_minutes: number;
  duel_tiers?: { wins: number[] };
  qr_rotate_time: string;
  explore_radius_m: number;
  duel: DuelSettings;
  languages: LanguageSettings;
  difficulty: DifficultyTable;
  step_rules: StepRules;
  rank_prizes: RankPrize[];
  payment?: PaymentSettings;
  play_zone?: PlayZone;
}

export interface TreeExchangeSetting {
  enabled: boolean;
  start_date: string | null;
  total: number;
  first_day: number;
  per_day: number;
  start_price: number;
  min_price: number;
  max_price: number;
  step_percent: number;
  per_phone_per_day: number;
  pickup: { th: string; en: string; zh: string };
  qr_minutes: number;
  open_claim: boolean;
}

export interface PaymentSettings {
  promptpay_qr_minutes: number;
  card_pending_minutes: number;
  free_play?: boolean;
}

/** Public subset sent to players (GET /settings/public). */
export type PublicSettings = Pick<
  Settings,
  | 'prices'
  | 'group_sizes'
  | 'atk_table'
  | 'gp_rate'
  | 'redeem'
  | 'languages'
  | 'park_hours'
  | 'replays_per_day'
  | 'duel'
  | 'checkin_token_minutes'
> & {
  max_atk: Record<Mode, number>;
  gp_sources: Pick<GpSources, 'quiz' | 'checkin' | 'scan' | 'duel_win' | 'duel_daily_cap'>;
  free_play: boolean;
  play_zone: PlayZone | null;
};

// ------------------------------------------------------------------ content shapes sent to the client

export type I18nText = Partial<Record<Lang, string>>;

/** Plant content handed to a mini game through props (games never call the API). */
export interface PlantContent {
  plantId: number;
  name: string;
  scientific: string;
  element: Element | null;
  art: string | null;
  facts: string[];
  /** images keyed by slot, e.g. { flower: url, leaf: url } for AR rainforest */
  gameAssets?: Record<string, string>;
  /**
   * items a sorting game deals (staff content, station 4 folkswipe): card_templates.game_assets.items
   * [{id, label:{th,en,zh}, image?, category}] with the label already in the player's language
   */
  gameItems?: GameItem[];
  quiz?: QuizItem[];
}

export interface GameItem {
  id: string;
  label: string;
  /** image URL, null = the game's own default picture */
  image: string | null;
  /** game-defined category key, e.g. folkswipe: beauty | clothing | folk_remedy | food | tools */
  category: string;
}

export interface QuizItem {
  q: string;
  choices: string[];
  answer: number;
}

/** Everything the PlantCard component needs (front + back). */
export interface CardView {
  id?: number | string;
  templateId?: number;
  kind: CardKind;
  cardName: string;
  sci: string;
  status?: string | null;
  cites?: string | null;
  station?: string;
  fact?: string;
  tier: Tier;
  atk?: number | null;
  step?: number | null;
  no?: string;
  art?: string | null;
  element?: Element | null;
  serial?: string;
  earnedAt?: string;
  seasonName?: string;
  back?: {
    traits?: string;
    significance?: string;
    status?: string;
    location?: string;
    didYouKnow?: string;
  };
  ownerName?: string;
}
