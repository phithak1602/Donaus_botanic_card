// Back office · cards and seasons (AdminCards /admin/cards, AdminCardEdit /admin/cards/:id; docs/08, GDD v0.3 §8).
// Server: backend/src/modules/admin-cards. Every change is written to audit_log.
//
//   GET    /admin/seasons                              → AdminSeason[] (newest first)
//   POST   /admin/seasons                AdminSeasonCreate → 201 AdminSeason (draft; copies plants + cards of copy_from)
//   PATCH  /admin/seasons/:id            AdminSeasonPatch  → AdminSeason (status draft→live→ended; 409 SEASON_NOT_READY lists what is missing)
//   GET    /admin/seasons/:id/stations                 → AdminSeasonStation[] (10 stations)
//   PUT    /admin/seasons/:id/stations/:stationId  AdminSeasonStationPut → AdminSeasonStation (draft season only)
//   GET    /admin/plants                               → AdminPlant[]
//   POST   /admin/plants                 AdminPlantCreate → 201 AdminPlant
//   GET    /admin/card-templates?season=&kind=&translation=&station=  → AdminCardSummary[]
//   GET    /admin/card-templates/:id                   → AdminCardTemplate
//   PATCH  /admin/card-templates/:id     AdminCardPatch → AdminCardTemplate (an incomplete card can be saved)
//   POST   /admin/card-templates/:id/images?slot=art|<game slot>|item  (multipart "image") → AdminImageUploaded
//   DELETE /admin/card-templates/:id/images/:slot      → AdminCardTemplate (art or a game slot)
//   POST   /admin/card-templates/:id/translation  AdminTranslationMark → AdminCardTemplate
import { LANGS } from './types';
import type { CardKind, Element, GameId, Lang, MascotId } from './types';

export const SEASON_STATUSES = ['draft', 'live', 'ended'] as const;
export type SeasonStatus = (typeof SEASON_STATUSES)[number];

/** card_templates.translation_status per language: pending = fields missing, done = every field filled, checked = reviewed */
export const TRANSLATION_STATES = ['pending', 'done', 'checked'] as const;
export type TranslationState = (typeof TRANSLATION_STATES)[number];
export type TranslatedLang = 'en' | 'zh';

export const CARD_KINDS = [
  'hero',
  'explorer',
  'knowledge',
  'heritage',
  'secret',
] as const satisfies readonly CardKind[];
export const MASCOT_IDS = ['pruk', 'chompu', 'kulab', 'cattleya', 'bua'] as const satisfies readonly MascotId[];

/** stations.plant_change (GDD v0.3 §8): staff = เปลี่ยนเองได้, needs_art = ต้องมีภาพครบชุด, fixed = คงที่ */
export type PlantChange = 'staff' | 'needs_art' | 'fixed';

/** Text fields of a card per language (card_templates.content). */
export interface AdminCardContent {
  front_fact: string;
  traits: string;
  significance: string;
  did_you_know: string;
}
export const CONTENT_FIELDS = ['front_fact', 'traits', 'significance', 'did_you_know'] as const;

/** Longest front-of-card fact, every language (docs/08 "ข้อเท็จจริงหน้าการ์ด (≤ 60 ตัวอักษร)"), in characters as seen. */
export const FRONT_FACT_MAX = 60;
export const QUIZ_CHOICES_MIN = 2;
export const QUIZ_CHOICES_MAX = 4;
export const STATION_FACTS = 3;

/** Length of a text as a reader counts it: Thai vowels/tone marks belong to their letter (grapheme clusters). */
export function textLength(s: string): number {
  const Seg = (
    Intl as unknown as {
      Segmenter?: new (l: string, o: { granularity: 'grapheme' }) => { segment(s: string): Iterable<unknown> };
    }
  ).Segmenter;
  if (!Seg) return [...s.replace(/[ัิ-ฺ็-๎]/g, '')].length;
  let n = 0;
  for (const _ of new Seg('th', { granularity: 'grapheme' }).segment(s)) n++;
  return n;
}

/** What a card has written, for cardMissing (server lists, publish check, editor, fixtures). */
export interface CardTextState {
  kind: CardKind;
  /** station card: 3 station facts + a mascot line are part of it */
  station: boolean;
  names: Partial<Record<Lang, string | null>>;
  places: Partial<Record<Lang, string | null>>;
  content: Record<Lang, AdminCardContent>;
  quiz: AdminQuiz | null;
  facts: Record<Lang, string[]>;
  lines: Record<Lang, string[]>;
}

export type CardPart = 'name' | 'place' | (typeof CONTENT_FIELDS)[number] | 'quiz' | 'facts' | 'lines';

export function cardMissing(s: CardTextState): string[] {
  const blank = (v: string | null | undefined) => !v || !v.trim();
  const choices = Math.max(QUIZ_CHOICES_MIN, s.quiz?.th.choices.length ?? 0);
  const out: string[] = [];
  for (const l of LANGS) {
    const check = (key: string, v: string | null | undefined) => {
      if (blank(v)) out.push(`${l}.${key}`);
    };
    check('name', s.names[l]);
    check('place', s.places[l]);
    for (const f of CONTENT_FIELDS) check(f, s.content[l]?.[f]);
    if (s.kind !== 'secret') {
      check('quiz.q', s.quiz?.[l]?.q);
      for (let i = 0; i < choices; i++) check(`quiz.${i}`, s.quiz?.[l]?.choices[i]);
    }
    if (s.station) {
      for (let i = 0; i < STATION_FACTS; i++) check(`facts.${i}`, s.facts[l]?.[i]);
      check(
        'lines',
        s.lines[l]?.find((x) => !blank(x)),
      );
    }
  }
  return out;
}

export function missingByLang(missing: readonly string[]): Record<Lang, number> {
  const count = (l: Lang) => missing.filter((k) => k.startsWith(`${l}.`)).length;
  return { th: count('th'), en: count('en'), zh: count('zh') };
}

export interface AdminQuizLang {
  q: string;
  choices: string[];
}
/** card_templates.quiz: one bonus question; `answer` = index of the right choice (same order in every language). */
export interface AdminQuiz {
  th: AdminQuizLang;
  en: AdminQuizLang;
  zh: AdminQuizLang;
  answer: number;
}

/** card_templates.game_assets.items[] (folkswipe: folk-use category; fb_planthome: habitat). */
export interface AdminGameItem {
  id: string;
  label: Record<Lang, string>;
  /** uploaded picture; null = the game uses the card art / its own picture */
  image: string | null;
  category: string;
}

/**
 * Pictures a game reads from card_templates.game_assets (DECISIONS.md). `slots[0]` is where an upload goes; the
 * others are older/specific names the game also accepts (filled when any of them has a picture).
 * kind 'points' = JSON [{x, y}] (fractions of the picture), not an image.
 */
export interface GameAssetNeed {
  game: GameId;
  key: string;
  slots: readonly string[];
  kind: 'image' | 'points';
}
export const GAME_ASSET_NEEDS: readonly GameAssetNeed[] = [
  { game: 'lotuspuzzle', key: 'puzzle', slots: ['puzzle'], kind: 'image' },
  { game: 'rainforest_ar', key: 'leaf', slots: ['leaf', 'joey_leaf', 'golden_leaf'], kind: 'image' },
  { game: 'rainforest_ar', key: 'flower', slots: ['flower', 'banana_flower'], kind: 'image' },
  { game: 'rainforest_ar', key: 'fruit', slots: ['fruit', 'kerriodoxa_fruit'], kind: 'image' },
  { game: 'fb_rainforest', key: 'flower', slots: ['flower'], kind: 'image' },
  { game: 'fb_rainforest', key: 'leaf', slots: ['leaf'], kind: 'image' },
  { game: 'fb_rainforest', key: 'fruit', slots: ['fruit'], kind: 'image' },
  { game: 'fb_rainforest', key: 'bract', slots: ['bract'], kind: 'image' },
  { game: 'fb_spotdiff', key: 'spotdiff_original', slots: ['spotdiff_original'], kind: 'image' },
  { game: 'fb_spotdiff', key: 'spotdiff_edited', slots: ['spotdiff_edited'], kind: 'image' },
  { game: 'fb_spotdiff', key: 'spotdiff_spots', slots: ['spotdiff_spots'], kind: 'points' },
  { game: 'explorer_lens', key: 'lens', slots: ['lens', 'plant', 'cutout'], kind: 'image' },
];

/** Category keys of game_assets.items per game (frontend/src/games/folkswipe, fb_planthome). */
export const GAME_ITEM_CATEGORIES: Partial<Record<GameId, readonly string[]>> = {
  folkswipe: ['beauty', 'clothing', 'folk_remedy', 'food', 'tools'],
  fb_planthome: ['rainforest', 'desert', 'wetland', 'highland'],
};
export const GAME_ITEMS_MAX = 30;

/**
 * Games whose own pictures are drawn by the graphics team and built into the game (GDD v0.3 §8 "ต้องมีภาพครบชุด" /
 * "คงที่"): nothing to upload here, the editor lists them so staff know what a plant change needs.
 */
export const STUDIO_ASSET_GAMES: readonly GameId[] = [
  'pitcher',
  'leafseeker',
  'cottoncatch',
  'pipes',
  'rootmaze',
  'pollinator',
  'butterfly_ar',
  'fb_camwater',
  'fb_frog',
  'fb_orchidmatch',
  'fb_lotusload',
];

export interface AdminPlant {
  id: number;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  scientific: string;
  family: string | null;
  status_iucn: string | null;
  cites: string | null;
  element: Element | null;
  default_role: CardKind;
  location_th: string | null;
  location_en: string | null;
  location_zh: string | null;
}
export type AdminPlantCreate = Omit<
  AdminPlant,
  | 'id'
  | 'name_en'
  | 'name_zh'
  | 'family'
  | 'status_iucn'
  | 'cites'
  | 'element'
  | 'location_th'
  | 'location_en'
  | 'location_zh'
> &
  Partial<
    Pick<
      AdminPlant,
      | 'name_en'
      | 'name_zh'
      | 'family'
      | 'status_iucn'
      | 'cites'
      | 'element'
      | 'location_th'
      | 'location_en'
      | 'location_zh'
    >
  >;
/** Plant columns editable from a card (they are shared by every season's cards of the plant). */
export type AdminPlantPatch = Partial<Omit<AdminPlant, 'id' | 'default_role'>>;

export interface AdminSeason {
  id: number;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  /** first and last day, Bangkok calendar dates (YYYY-MM-DD) */
  start_date: string;
  end_date: string;
  starts_at: string;
  ends_at: string;
  status: SeasonStatus;
  created_at: string;
  stations: { total: number; without_card: number[] };
  cards: { total: number; complete: number | null };
  /** why it cannot go live yet: CARDS_INCOMPLETE, STATION_WITHOUT_PLANT, ENDED_IN_PAST (empty = can be published) */
  blockers: string[];
}

export interface SeasonMissingCard {
  id: number;
  card_no: string;
  plant_name_th: string;
  station_id: number | null;
  missing: string[];
}

export interface SeasonNotReady {
  blockers: string[];
  stations: number[];
  cards: SeasonMissingCard[];
}

export interface AdminSeasonCreate {
  name_th: string;
  name_en?: string | null;
  name_zh?: string | null;
  start_date: string;
  end_date: string;
  /** copy station plants + every card (content, pictures, quiz); default the newest season */
  copy_from?: number | null;
}

export interface AdminSeasonPatch {
  name_th?: string;
  name_en?: string | null;
  name_zh?: string | null;
  start_date?: string;
  end_date?: string;
  /** draft → live (publish) or live → ended */
  status?: 'live' | 'ended';
  /** with status 'live': end the season that is live now in the same step (only one season is live) */
  end_live?: boolean;
}

/** Status/progress of one card template (lists). */
export interface AdminCardSummary {
  id: number;
  season_id: number;
  plant_id: number;
  plant_name_th: string;
  scientific: string;
  station_id: number | null;
  kind: CardKind;
  card_no: string;
  art_url: string | null;
  translation: Record<TranslatedLang, TranslationState>;
  /** cardMissing keys, empty = the card is complete */
  missing: string[];
  /** pictures the station's games read (main + fallback games; art not counted) */
  assets: { needed: number; filled: number };
  updated_at: string;
}

export interface AdminSeasonStation {
  station_id: number;
  house_name_th: string;
  game: GameId;
  fallback_game: GameId;
  plant_change: PlantChange;
  plant: { id: number; name_th: string; scientific: string } | null;
  /** plant differs from the same station in the season before (AdminCards "(ใหม่)") */
  plant_is_new: boolean;
  host_mascot: MascotId | null;
  template: AdminCardSummary | null;
}

export interface AdminSeasonStationPut {
  plant_id?: number;
  host_mascot?: MascotId;
  /** needs_art stations: the graphics team has made the game pictures of the new plant (required to change it) */
  art_ready?: boolean;
}

export interface AdminCardTemplate extends AdminCardSummary {
  season_status: SeasonStatus;
  plant: AdminPlant;
  station: {
    id: number;
    house_name_th: string;
    game: GameId;
    fallback_game: GameId;
    fallback_options: GameId[];
    plant_change: PlantChange;
  } | null;
  content: Record<Lang, AdminCardContent>;
  /** 3 lines per language (empty string = not written) */
  station_facts: Record<Lang, string[]>;
  quiz: AdminQuiz | null;
  host_mascot: MascotId | null;
  mascot_lines: Record<Lang, string[]>;
  game_assets: { slots: Record<string, string>; items: AdminGameItem[] };
  /** games of this card (station main + allowed fallbacks, or explorer_lens) and what they read */
  games: GameId[];
  needs: GameAssetNeed[];
  item_categories: Partial<Record<GameId, readonly string[]>>;
  translation_reviewer: string | null;
  /** structure (plant, card number) is fixed once the season is live; everything is read-only when it ended */
  locked: { structure: boolean; content: boolean };
}

export interface AdminCardPatch {
  plant?: AdminPlantPatch;
  card_no?: string;
  content?: Partial<Record<Lang, Partial<AdminCardContent>>>;
  station_facts?: Partial<Record<Lang, string[]>>;
  quiz?: AdminQuiz | null;
  host_mascot?: MascotId | null;
  mascot_lines?: Partial<Record<Lang, string[]>>;
  /** slots: URL / points JSON, null = remove; items replace the whole list */
  game_assets?: { slots?: Record<string, string | null>; items?: AdminGameItem[] };
  translation_reviewer?: string | null;
}

export interface AdminTranslationMark {
  lang: TranslatedLang;
  checked: boolean;
  reviewer?: string | null;
}

export interface AdminImageUploaded {
  url: string;
  width: number | null;
  height: number | null;
  /** the card after the change (slot art / game slot); unchanged for slot=item (the URL goes into an items PATCH) */
  template: AdminCardTemplate;
}

/** Card art size asked by the design ("ภาพวาดการ์ด · 1024×1024 ✓"). */
export const CARD_ART_SIZE = 1024;
