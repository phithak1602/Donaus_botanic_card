// Fixture: AdminCards / AdminCardEdit (seasons, plants per station, card templates). Sample values from the designs
// (handoff/design/screens/AdminCards.dc.html, AdminCardEdit.dc.html): ฤดูกาล 1 live until 31 มี.ค. 2570, ฤดูกาล 2
// draft from 1 เม.ย. 2570 with 7/10 station cards approved (5 รอข้อมูล, 8 ใบทอง (ใหม่) and 10 เตยทะเล (ใหม่) รอตรวจ),
// row 8 open in the side panel (AR pictures leaf ✓ flower ✓ fruit missing); card 107 = ถังทอง of station 7 in
// review (the AdminCardEdit design: TH/EN complete, 中文 name/place/front only). Texts not in the designs (traits,
// facts, mascot lines) are short samples. Translation chips of the list rows follow the design colours.
// State lives for the browser tab; uploads become blob: URLs.
import type {
  AdminCardContent,
  AdminCardSummary,
  AdminCardTemplate,
  AdminGameItem,
  AdminPlant,
  AdminQuiz,
  AdminSeason,
  AdminSeasonStation,
  CardKind,
  GameId,
  Lang,
  MascotId,
  PlantChange,
  ReviewStatus,
  TranslatedLang,
  TranslationState,
} from '@bcq/shared';
import {
  CONTENT_FIELDS,
  GAME_ASSET_NEEDS,
  GAME_ITEM_CATEGORIES,
  FRONT_FACT_MAX,
  countMissing,
  textLength,
} from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

const LANGS: Lang[] = ['th', 'en', 'zh'];
const AT = '2026-12-04T03:00:00.000Z';

// ── stations (seed) ──
const STATIONS: { id: number; house: string; game: GameId; fb: GameId; change: PlantChange; options: GameId[] }[] = [
  { id: 1, house: 'พืชกินแมลง', game: 'pitcher', fb: 'fb_quiz', change: 'fixed', options: ['fb_quiz'] },
  { id: 2, house: 'ไม้ใบ', game: 'leafseeker', fb: 'fb_spotdiff', change: 'fixed', options: ['fb_quiz', 'fb_spotdiff'] },
  { id: 3, house: 'พฤกษศาสตร์พื้นบ้าน', game: 'cottoncatch', fb: 'fb_quiz', change: 'needs_art', options: ['fb_quiz'] },
  {
    id: 4,
    house: 'พืชสมุนไพร',
    game: 'folkswipe',
    fb: 'fb_planthome',
    change: 'staff',
    options: ['fb_quiz', 'fb_planthome'],
  },
  {
    id: 5,
    house: 'วงศ์สับปะรด',
    game: 'pipes',
    fb: 'fb_planthome',
    change: 'fixed',
    options: ['fb_quiz', 'fb_planthome'],
  },
  { id: 6, house: 'บัว', game: 'lotuspuzzle', fb: 'fb_quiz', change: 'staff', options: ['fb_quiz'] },
  {
    id: 7,
    house: 'พืชทนแล้ง',
    game: 'rootmaze',
    fb: 'fb_camwater',
    change: 'needs_art',
    options: ['fb_quiz', 'fb_camwater'],
  },
  {
    id: 8,
    house: 'ป่าดิบชื้น',
    game: 'rainforest_ar',
    fb: 'fb_rainforest',
    change: 'staff',
    options: ['fb_quiz', 'fb_rainforest'],
  },
  {
    id: 9,
    house: 'กล้วยไม้',
    game: 'pollinator',
    fb: 'fb_orchidmatch',
    change: 'staff',
    options: ['fb_quiz', 'fb_spotdiff', 'fb_orchidmatch'],
  },
  {
    id: 10,
    house: 'ไม้น้ำและผีเสื้อ',
    game: 'butterfly_ar',
    fb: 'fb_frog',
    change: 'needs_art',
    options: ['fb_quiz', 'fb_frog', 'fb_lotusload'],
  },
];

// ── plants ──
const P = (
  id: number,
  name_th: string,
  scientific: string,
  role: CardKind,
  more: Partial<AdminPlant> = {},
): AdminPlant => ({
  id,
  name_th,
  name_en: null,
  name_zh: null,
  scientific,
  family: null,
  status_iucn: null,
  cites: null,
  element: null,
  default_role: role,
  location_th: null,
  location_en: null,
  location_zh: null,
  ...more,
});
const plants = new Map<number, AdminPlant>(
  [
    P(1, 'กุหลาบควีนสิริกิติ์', "Rosa 'Queen Sirikit'", 'heritage'),
    P(2, 'ดอนญ่าควีนสิริกิติ์', "Mussaenda 'Queen Sirikit'", 'heritage'),
    P(3, 'หญ้าต้น', 'Xanthorrhoea glauca', 'explorer', { status_iucn: 'LC', element: 'dry' }),
    P(4, 'ถังทอง', 'Kroenleinia grusonii', 'hero', {
      name_en: 'Golden barrel cactus',
      name_zh: '金琥',
      family: 'Cactaceae',
      status_iucn: 'EN',
      cites: 'II',
      element: 'dry',
      location_th: 'โรงเรือน 7 พืชทนแล้ง',
      location_en: 'Greenhouse 7, Desert plants',
      location_zh: '7号温室，耐旱植物',
    }),
    P(5, 'ต้นซิกแซก', 'Decarya madagascariensis', 'knowledge', { status_iucn: 'NT', cites: 'II' }),
    P(6, 'กุหลาบพุกาม', 'Pereskia bleo', 'knowledge', { status_iucn: 'LC', cites: 'II' }),
    P(7, 'โมกราชินี', 'Wrightia sirikitiae', 'heritage', { status_iucn: 'EN' }),
    P(8, 'แคสันติสุข', 'Santisukia kerrii', 'knowledge', { status_iucn: 'VU (TH)' }),
    P(9, 'ใบทอง', 'Phanera aureifolia', 'knowledge', {
      name_en: 'Golden-leaved bauhinia',
      status_iucn: 'EN',
      element: 'forest',
      location_th: 'สถานี 8 ป่าดิบชื้น',
    }),
    P(10, 'ปาล์มบังสูรย์', 'Johannesteijsmannia altifrons', 'knowledge', { status_iucn: 'VU (TH)' }),
    P(11, 'กล้วยศรีนรา', 'Musa gracilis', 'knowledge', { status_iucn: 'LC' }),
    P(12, 'ปาล์มเจ้าเมืองถลาง', 'Kerriodoxa elegans', 'hero', {
      status_iucn: 'EN',
      element: 'forest',
      location_th: 'สถานี 8 โรงเรือนป่าดิบชื้น',
    }),
    P(13, 'พลูช้าง', 'Vanilla siamensis', 'hero', {
      cites: 'II',
      element: 'forest',
      location_th: 'สถานี 9 โรงเรือนกล้วยไม้',
    }),
    P(14, 'ว่านกีบแรด', 'Angiopteris evecta', 'secret', { status_iucn: 'LC' }),
    P(15, 'ห่อข้าวสีดา', 'Platycerium coronarium', 'knowledge', { status_iucn: 'LC' }),
    P(16, 'บัวกระด้ง', 'Victoria amazonica', 'hero', { status_iucn: 'LC', element: 'water' }),
    P(17, 'ปรงทอง', 'Acrostichum aureum', 'knowledge', { status_iucn: 'LC' }),
    P(18, 'เตยด่าง', 'Pandanus tectorius', 'knowledge', { status_iucn: 'LC' }),
    P(19, 'เสม็ดขาว', 'Melaleuca cajuputi', 'explorer', { status_iucn: 'LC', element: 'water' }),
    P(20, 'ปรงเขาชะเมา', 'Cycas chamaoensis', 'explorer', { status_iucn: 'EN', cites: 'II', element: 'dry' }),
    P(21, 'บัวควีนสิริกิติ์', "Nymphaea 'Queen Sirikit'", 'heritage'),
    P(22, 'กระแจะ (ทานาคา)', 'Naringi crenulata', 'hero', { status_iucn: 'LC', element: 'forest' }),
    P(23, 'ฝ้าย', 'Gossypium herbaceum', 'hero', { element: 'dry' }),
    P(24, 'หญ้าถอดบ้อง', 'Equisetum diffusum', 'hero', { status_iucn: 'LC', element: 'water' }),
    P(25, 'เขนงนายพราน', 'Nepenthes mirabilis', 'hero', { status_iucn: 'LC', cites: 'II', element: 'water' }),
    P(26, 'สับปะรดสี (รอสวนเลือก)', 'Bromeliaceae (species to be chosen)', 'hero', { element: 'forest' }),
    P(27, 'เตยทะเล', 'Pandanus odorifer', 'hero', { element: 'water' }),
  ].map((p) => [p.id, p]),
);

// ── seasons ──
interface FxSeason {
  id: number;
  name_th: string;
  name_en: string | null;
  name_zh: string | null;
  start_date: string;
  end_date: string;
  status: AdminSeason['status'];
}
const seasons: FxSeason[] = [
  {
    id: 1,
    name_th: 'ฤดูกาล 1',
    name_en: 'Season 1',
    name_zh: '第1赛季',
    start_date: '2026-12-01',
    end_date: '2027-03-31',
    status: 'live',
  },
  {
    id: 2,
    name_th: 'ฤดูกาล 2',
    name_en: 'Season 2',
    name_zh: '第2赛季',
    start_date: '2027-04-01',
    end_date: '2027-07-31',
    status: 'draft',
  },
];

// ── card templates ──
const emptyContent = (): Record<Lang, AdminCardContent> => ({
  th: { front_fact: '', traits: '', significance: '', did_you_know: '' },
  en: { front_fact: '', traits: '', significance: '', did_you_know: '' },
  zh: { front_fact: '', traits: '', significance: '', did_you_know: '' },
});
interface FxTpl {
  id: number;
  season_id: number;
  plant_id: number;
  station_id: number | null;
  kind: CardKind;
  card_no: string;
  art_url: string | null;
  content: Record<Lang, AdminCardContent>;
  facts: Record<Lang, string[]>;
  quiz: AdminQuiz | null;
  mascot: MascotId | null;
  lines: Record<Lang, string[]>;
  slots: Record<string, string>;
  items: AdminGameItem[];
  review: ReviewStatus;
  reviewer: string | null;
  trReviewer: string | null;
  note: string | null;
  approvedAt: string | null;
  checked: Partial<Record<TranslatedLang, boolean>>;
  /** list colours of the design rows (dropped once the card is edited here) */
  trOverride?: Record<TranslatedLang, TranslationState>;
  isNew?: boolean;
}
const templates = new Map<number, FxTpl>();
const tpl = (t: Partial<FxTpl> & Pick<FxTpl, 'id' | 'season_id' | 'plant_id' | 'kind' | 'card_no'>): FxTpl => {
  const full: FxTpl = {
    station_id: null,
    art_url: null,
    content: emptyContent(),
    facts: { th: ['', '', ''], en: ['', '', ''], zh: ['', '', ''] },
    quiz: null,
    mascot: null,
    lines: { th: [], en: [], zh: [] },
    slots: {},
    items: [],
    review: 'draft',
    reviewer: null,
    trReviewer: null,
    note: null,
    approvedAt: null,
    checked: {},
    ...t,
  };
  templates.set(full.id, full);
  return full;
};

const MASCOT: Record<number, MascotId> = {
  1: 'pruk',
  2: 'pruk',
  3: 'cattleya',
  4: 'cattleya',
  5: 'chompu',
  6: 'bua',
  7: 'kulab',
  8: 'pruk',
  9: 'cattleya',
  10: 'bua',
};
const ART: Record<number, string> = {
  4: IMG.card_golden_barrel,
  9: IMG.card_phanera_golden_leaf,
  12: IMG.card_kerriodoxa_palm,
  13: IMG.card_vanilla_siamensis,
  16: IMG.card_victoria_lily,
};
const FRONT: Record<number, string> = {
  4: 'ถิ่นเดิมในเม็กซิโกถูกทำลายจากการสร้างเขื่อน',
  9: 'ใต้ใบมีขนสีทองเป็นประกาย พบในป่าภาคใต้ของไทย',
  13: 'กล้วยไม้เถา ญาติในป่าของวานิลลาการค้า',
};

// season 2 (design table): [station, plant, status]; translation colours via trOverride
const S2: [number, number, ReviewStatus][] = [
  [1, 25, 'approved'],
  [2, 24, 'approved'],
  [3, 23, 'approved'],
  [4, 22, 'approved'],
  [5, 26, 'draft'],
  [6, 21, 'approved'],
  [7, 4, 'approved'],
  [8, 9, 'review'],
  [9, 13, 'approved'],
  [10, 27, 'review'],
];
for (const [st, plant, review] of S2) {
  tpl({
    id: 200 + st,
    season_id: 2,
    plant_id: plant,
    station_id: st,
    kind: st === 6 ? 'heritage' : 'hero',
    card_no: `No.${String(st).padStart(2, '0')}/10`,
    art_url: ART[plant] ?? null,
    mascot: MASCOT[st],
    review,
    approvedAt: review === 'approved' ? AT : null,
    reviewer: review === 'approved' ? 'ดร.ทดสอบ ตัวอย่าง' : null,
    content: {
      ...emptyContent(),
      th: { front_fact: FRONT[plant] ?? '', traits: '', significance: '', did_you_know: '' },
    },
    trOverride: { en: review === 'approved' ? 'checked' : 'done', zh: [1, 2, 9].includes(st) ? 'checked' : 'done' },
    isNew: st === 8 || st === 10,
    slots: st === 8 ? { leaf: IMG.leaf, flower: IMG.orchid } : {},
  });
}
// season 1 (live): the seed plants; card 107 = the AdminCardEdit design (edited after publishing → in review)
const S1: [number, number][] = [
  [1, 25],
  [2, 24],
  [3, 23],
  [4, 22],
  [5, 26],
  [6, 21],
  [7, 4],
  [8, 12],
  [9, 13],
  [10, 16],
];
for (const [st, plant] of S1)
  tpl({
    id: 100 + st,
    season_id: 1,
    plant_id: plant,
    station_id: st,
    kind: st === 6 ? 'heritage' : 'hero',
    card_no: `No.${String(st).padStart(2, '0')}/10`,
    art_url: ART[plant] ?? null,
    mascot: MASCOT[st],
    review: 'approved',
    approvedAt: AT,
    reviewer: 'ดร.ทดสอบ ตัวอย่าง',
    content: {
      ...emptyContent(),
      th: { front_fact: FRONT[plant] ?? '', traits: '', significance: '', did_you_know: '' },
    },
    trOverride: { en: 'checked', zh: 'done' },
  });
Object.assign(templates.get(107)!, {
  review: 'review',
  approvedAt: null,
  reviewer: null,
  trOverride: undefined,
  content: {
    th: {
      front_fact: 'ถิ่นเดิมในเม็กซิโกถูกทำลายจากการสร้างเขื่อน',
      traits: 'ลำต้นกลม มีสันนูน 21–37 สัน หนามสีเหลืองทอง',
      significance: 'ใกล้สูญพันธุ์ในธรรมชาติ แต่ปลูกเลี้ยงกันทั่วโลก',
      did_you_know: 'ต้นที่ปลูกในสวนบางต้นอายุหลายสิบปี',
    },
    en: {
      front_fact: 'Its wild home in Mexico was lost to a dam',
      traits: 'Round stem with 21–37 ribs and golden spines',
      significance: 'Endangered in the wild, grown all over the world',
      did_you_know: 'Some plants in the garden are decades old',
    },
    zh: { front_fact: '墨西哥原产地因修建水坝而被毁', traits: '', significance: '', did_you_know: '' },
  },
  quiz: {
    th: { q: 'รากของถังทองแผ่ไปทางไหน?', choices: ['แผ่กว้างใกล้ผิวดิน', 'หยั่งลึกตรงลงไป'] },
    en: { q: 'Which way do its roots spread?', choices: ['Wide, near the surface', 'Straight down, deep'] },
    zh: { q: '', choices: ['', ''] },
    answer: 0,
  },
  facts: {
    th: ['รากแผ่กว้างใกล้ผิวดินเพื่อรับน้ำฝน', 'ลำต้นเก็บน้ำได้มาก', 'หนามช่วยบังแดดให้ลำต้น'],
    en: ['Shallow, wide roots catch the rain', 'The stem stores water', 'Spines shade the stem'],
    zh: ['', '', ''],
  },
  lines: { th: ['มาดูถังทองกัน รากของมันแผ่กว้างเพื่อเก็บน้ำฝน'], en: ["Let's meet the golden barrel cactus!"], zh: [] },
} satisfies Partial<FxTpl>);

// other cards of season 2 (the seed list: explorer, knowledge, heritage of signs, secret)
const OTHERS: [number, CardKind, string][] = [
  [1, 'heritage', 'H1/04'],
  [2, 'heritage', 'H2/04'],
  [3, 'explorer', 'E1/03'],
  [5, 'knowledge', 'K1/09'],
  [6, 'knowledge', 'K2/09'],
  [7, 'heritage', 'H3/04'],
  [8, 'knowledge', 'K3/09'],
  [10, 'knowledge', 'K5/09'],
  [11, 'knowledge', 'K6/09'],
  [14, 'secret', 'S1/01'],
  [15, 'knowledge', 'K7/09'],
  [17, 'knowledge', 'K8/09'],
  [18, 'knowledge', 'K9/09'],
  [19, 'explorer', 'E3/03'],
  [20, 'explorer', 'E2/03'],
  [12, 'knowledge', 'K4/09'],
];
OTHERS.forEach(([plant, kind, no], i) =>
  tpl({ id: 300 + i, season_id: 2, plant_id: plant, kind, card_no: no, review: 'approved' }),
);

// ── views ──
const station = (id: number | null) => STATIONS.find((s) => s.id === id) ?? null;
const shownGames = (t: FxTpl): GameId[] => {
  const s = station(t.station_id);
  if (s) return [...new Set([s.game, s.fb])];
  return t.kind === 'explorer' ? ['explorer_lens'] : [];
};
const allGames = (t: FxTpl): GameId[] => {
  const s = station(t.station_id);
  return s ? [...new Set([s.game, ...s.options, s.fb])] : shownGames(t);
};
const plantOf = (t: FxTpl) => plants.get(t.plant_id)!;

function missing(t: FxTpl) {
  const p = plantOf(t);
  return countMissing({
    kind: t.kind,
    station: t.station_id != null,
    names: { th: p.name_th, en: p.name_en, zh: p.name_zh },
    places: { th: p.location_th, en: p.location_en, zh: p.location_zh },
    content: t.content,
    quiz: t.quiz,
    facts: t.facts,
    lines: t.lines,
  });
}

function summary(t: FxTpl): AdminCardSummary {
  const m = missing(t);
  const tr = (l: TranslatedLang): TranslationState =>
    t.trOverride?.[l] ?? (m[l] > 0 ? 'pending' : t.checked[l] ? 'checked' : 'done');
  const needs = GAME_ASSET_NEEDS.filter((n) => shownGames(t).includes(n.game));
  const firsts = new Map<string, boolean>();
  for (const n of needs) firsts.set(n.slots[0], (firsts.get(n.slots[0]) ?? false) || n.slots.some((s) => !!t.slots[s]));
  return {
    id: t.id,
    season_id: t.season_id,
    plant_id: t.plant_id,
    plant_name_th: plantOf(t).name_th,
    scientific: plantOf(t).scientific,
    station_id: t.station_id,
    kind: t.kind,
    card_no: t.card_no,
    art_url: t.art_url,
    review_status: t.review,
    approved_at: t.approvedAt,
    botanist_reviewer: t.reviewer,
    translation: { en: tr('en'), zh: tr('zh') },
    missing: m,
    assets: { needed: firsts.size, filled: [...firsts.values()].filter(Boolean).length },
    updated_at: AT,
  };
}

function full(t: FxTpl): AdminCardTemplate {
  const s = station(t.station_id);
  const season = seasons.find((x) => x.id === t.season_id)!;
  const cats: AdminCardTemplate['item_categories'] = {};
  for (const g of allGames(t)) if (GAME_ITEM_CATEGORIES[g]) cats[g] = GAME_ITEM_CATEGORIES[g];
  return {
    ...summary(t),
    season_status: season.status,
    plant: plantOf(t),
    station: s
      ? {
          id: s.id,
          house_name_th: s.house,
          game: s.game,
          fallback_game: s.fb,
          fallback_options: s.options,
          plant_change: s.change,
        }
      : null,
    content: t.content,
    station_facts: t.facts,
    quiz: t.quiz,
    host_mascot: t.mascot,
    mascot_lines: t.lines,
    game_assets: { slots: t.slots, items: t.items },
    games: shownGames(t),
    needs: GAME_ASSET_NEEDS.filter((n) => shownGames(t).includes(n.game)),
    item_categories: cats,
    review: {
      status: t.review,
      botanist_reviewer: t.reviewer,
      translation_reviewer: t.trReviewer,
      note: t.note,
      approved_at: t.approvedAt,
      approved_by: t.approvedAt ? 'สมหญิง ใจดี' : null,
    },
    locked: { structure: season.status !== 'draft', content: season.status === 'ended' },
  };
}

const seasonTpls = (id: number) => [...templates.values()].filter((t) => t.season_id === id);
const stationTpl = (seasonId: number, st: number) => seasonTpls(seasonId).find((t) => t.station_id === st) ?? null;

function seasonView(s: FxSeason): AdminSeason {
  const all = seasonTpls(s.id);
  const ok = (t: FxTpl) => t.review === 'approved';
  const st = STATIONS.map((x) => stationTpl(s.id, x.id));
  const blockers: string[] = [];
  if (st.some((t) => !t)) blockers.push('STATION_WITHOUT_PLANT');
  if (!all.length || all.some((t) => !ok(t))) blockers.push('NOT_APPROVED');
  return {
    ...s,
    starts_at: `${s.start_date}T00:00:00.000+07:00`,
    ends_at: `${s.end_date}T23:59:59.999+07:00`,
    created_at: AT,
    stations: { total: STATIONS.length, approved: st.filter((t) => t && ok(t)).length },
    cards: { total: all.length, approved: all.filter(ok).length },
    blockers: s.status === 'draft' ? blockers : [],
  };
}

function stationRows(seasonId: number): AdminSeasonStation[] {
  return STATIONS.map((s) => {
    const t = stationTpl(seasonId, s.id);
    const p = t ? plantOf(t) : null;
    return {
      station_id: s.id,
      house_name_th: s.house,
      game: s.game,
      fallback_game: s.fb,
      plant_change: s.change,
      plant: p ? { id: p.id, name_th: p.name_th, scientific: p.scientific } : null,
      plant_is_new: !!t?.isNew,
      host_mascot: t?.mascot ?? null,
      template: t ? summary(t) : null,
    };
  });
}

const fail = (code: string, status = 400): never => {
  throw new ApiError(code, status);
};
const need = <T>(v: T | undefined | null, code: string): T => (v == null ? fail(code, 404) : v);
const editable = (t: FxTpl) =>
  seasons.find((s) => s.id === t.season_id)!.status !== 'ended' || fail('SEASON_ENDED', 409);
const resetApproval = (t: FxTpl) => {
  if (t.review === 'approved') t.review = 'draft';
  t.approvedAt = null;
  t.trOverride = undefined;
};
let seq = 1000;

export const routes: FixtureRoute[] = [
  [
    'GET',
    '/admin/seasons',
    () => [...seasons].sort((a, b) => b.start_date.localeCompare(a.start_date)).map(seasonView),
  ],
  [
    'POST',
    '/admin/seasons',
    (_p, b) => {
      const id = Math.max(...seasons.map((s) => s.id)) + 1;
      const s: FxSeason = {
        id,
        name_th: b.name_th,
        name_en: b.name_en ?? null,
        name_zh: b.name_zh ?? null,
        start_date: b.start_date,
        end_date: b.end_date,
        status: 'draft',
      };
      const from =
        b.copy_from === undefined
          ? [...seasons].sort((a, c) => c.start_date.localeCompare(a.start_date))[0]?.id
          : b.copy_from;
      seasons.push(s);
      if (from != null)
        for (const t of seasonTpls(from))
          tpl({
            ...structuredClone(t),
            id: ++seq,
            season_id: id,
            review: 'draft',
            approvedAt: null,
            reviewer: null,
            isNew: false,
          });
      return seasonView(s);
    },
  ],
  [
    'PATCH',
    '/admin/seasons/:id',
    (p, b) => {
      const s = need(
        seasons.find((x) => x.id === Number(p.id)),
        'SEASON_NOT_FOUND',
      );
      if (s.status === 'ended') fail('SEASON_ENDED', 409);
      if (b.status === 'live') {
        if (seasonView(s).blockers.length) fail('SEASON_NOT_READY', 409);
        const live = seasons.find((x) => x.status === 'live' && x.id !== s.id);
        if (live && !b.end_live) throw new ApiError('ANOTHER_SEASON_LIVE', 409, undefined, { season_id: live.id });
        if (live) live.status = 'ended';
        s.status = 'live';
      } else if (b.status === 'ended') s.status = 'ended';
      for (const k of ['name_th', 'name_en', 'name_zh', 'start_date', 'end_date'] as const)
        if (b[k] !== undefined) s[k] = b[k];
      return seasonView(s);
    },
  ],
  ['GET', '/admin/seasons/:id/stations', (p) => stationRows(Number(p.id))],
  [
    'PUT',
    '/admin/seasons/:id/stations/:stationId',
    (p, b) => {
      const sid = Number(p.id);
      const st = need(station(Number(p.stationId)), 'STATION_NOT_FOUND');
      const season = need(
        seasons.find((x) => x.id === sid),
        'SEASON_NOT_FOUND',
      );
      const t = stationTpl(sid, st.id);
      if (b.plant_id != null && b.plant_id !== t?.plant_id) {
        if (season.status !== 'draft') fail('SEASON_LIVE', 409);
        if (st.change === 'fixed') fail('PLANT_FIXED', 409);
        if (st.change === 'needs_art' && !b.art_ready) fail('NEEDS_ART', 409);
        need(plants.get(b.plant_id), 'PLANT_NOT_FOUND');
        if (seasonTpls(sid).some((x) => x.station_id != null && x.station_id !== st.id && x.plant_id === b.plant_id))
          fail('PLANT_IN_USE', 409);
        if (t) templates.delete(t.id);
        tpl({
          id: ++seq,
          season_id: sid,
          plant_id: b.plant_id,
          station_id: st.id,
          kind: t?.kind ?? 'hero',
          card_no: t?.card_no ?? `No.${String(st.id).padStart(2, '0')}/10`,
          mascot: b.host_mascot ?? t?.mascot ?? 'pruk',
          isNew: true,
        });
      } else if (t && b.host_mascot) t.mascot = b.host_mascot;
      return stationRows(sid).find((r) => r.station_id === st.id);
    },
  ],
  ['GET', '/admin/plants', () => [...plants.values()]],
  [
    'POST',
    '/admin/plants',
    (_p, b) => {
      if ([...plants.values()].some((x) => x.scientific === b.scientific)) fail('PLANT_EXISTS', 409);
      const p = P(Math.max(...plants.keys()) + 1, b.name_th, b.scientific, b.default_role, b);
      plants.set(p.id, p);
      return p;
    },
  ],
  [
    'GET',
    '/admin/card-templates',
    (_p, _b, qs) => {
      const season = Number(qs.get('season') ?? 2);
      return seasonTpls(season)
        .filter((t) => !qs.get('kind') || t.kind === qs.get('kind'))
        .filter((t) => !qs.get('review') || t.review === qs.get('review'))
        .filter((t) =>
          qs.get('station') == null
            ? true
            : qs.get('station') === '0'
              ? t.station_id == null
              : t.station_id === Number(qs.get('station')),
        )
        .sort((a, b) => (a.station_id ?? 99) - (b.station_id ?? 99) || a.card_no.localeCompare(b.card_no))
        .map(summary)
        .filter((s) => {
          const f = qs.get('translation');
          if (!f) return true;
          const v = Object.values(s.translation);
          const bucket = v.includes('pending') ? 'pending' : v.every((x) => x === 'checked') ? 'checked' : 'done';
          return bucket === f;
        });
    },
  ],
  ['GET', '/admin/card-templates/:id', (p) => full(need(templates.get(Number(p.id)), 'CARD_NOT_FOUND'))],
  [
    'PATCH',
    '/admin/card-templates/:id',
    (p, b) => {
      const t = need(templates.get(Number(p.id)), 'CARD_NOT_FOUND');
      editable(t);
      let content = false;
      if (b.plant) {
        Object.assign(
          plants.get(t.plant_id)!,
          Object.fromEntries(Object.entries(b.plant).map(([k, v]) => [k, v === '' ? null : v])),
        );
        content = true;
      }
      if (b.content)
        for (const l of LANGS)
          for (const f of CONTENT_FIELDS) {
            const v = b.content[l]?.[f];
            if (v === undefined || v === t.content[l][f]) continue;
            if (f === 'front_fact' && textLength(v) > FRONT_FACT_MAX)
              throw new ApiError('FRONT_FACT_TOO_LONG', 400, undefined, { lang: l });
            t.content[l][f] = v;
            content = true;
          }
      if (b.station_facts)
        for (const l of LANGS)
          if (b.station_facts[l]) {
            t.facts[l] = [0, 1, 2].map((i) => b.station_facts[l][i] ?? '');
            content = true;
          }
      if (b.quiz !== undefined) {
        t.quiz = b.quiz;
        content = true;
      }
      if (b.mascot_lines)
        for (const l of LANGS)
          if (b.mascot_lines[l]) {
            t.lines[l] = b.mascot_lines[l].filter(Boolean);
            content = true;
          }
      if (b.host_mascot !== undefined) t.mascot = b.host_mascot;
      if (b.game_assets?.slots) {
        for (const [k, v] of Object.entries(b.game_assets.slots as Record<string, string | null>)) {
          if (v) t.slots[k] = v;
          else delete t.slots[k];
        }
        content = true;
      }
      if (b.game_assets?.items) {
        t.items = b.game_assets.items;
        content = true;
      }
      if (b.botanist_reviewer !== undefined) t.reviewer = b.botanist_reviewer || null;
      if (b.translation_reviewer !== undefined) t.trReviewer = b.translation_reviewer || null;
      if (b.review_note !== undefined) t.note = b.review_note || null;
      if (content) resetApproval(t);
      return full(t);
    },
  ],
  [
    'POST',
    '/admin/card-templates/:id/submit',
    (p) => {
      const t = need(templates.get(Number(p.id)), 'CARD_NOT_FOUND');
      editable(t);
      if (missing(t).th > 0) throw new ApiError('CONTENT_INCOMPLETE', 409, undefined, { missing: missing(t) });
      if (t.review !== 'approved') t.review = 'review';
      return full(t);
    },
  ],
  [
    'POST',
    '/admin/card-templates/:id/approve',
    (p, b) => {
      const t = need(templates.get(Number(p.id)), 'CARD_NOT_FOUND');
      editable(t);
      if (t.review === 'approved') fail('ALREADY_APPROVED', 409);
      const reviewer = b?.botanist_reviewer || t.reviewer;
      if (!reviewer) fail('REVIEWER_REQUIRED');
      if (missing(t).th > 0) throw new ApiError('CONTENT_INCOMPLETE', 409, undefined, { missing: missing(t) });
      Object.assign(t, {
        review: 'approved',
        reviewer,
        approvedAt: new Date().toISOString(),
        note: b?.note ?? t.note,
        trReviewer: b?.translation_reviewer ?? t.trReviewer,
      });
      if (t.trReviewer) for (const l of ['en', 'zh'] as const) if (missing(t)[l] === 0) t.checked[l] = true;
      return full(t);
    },
  ],
  [
    'POST',
    '/admin/card-templates/:id/return',
    (p, b) => {
      const t = need(templates.get(Number(p.id)), 'CARD_NOT_FOUND');
      if (!b?.note) fail('VALIDATION');
      Object.assign(t, { review: 'returned', note: b.note, approvedAt: null });
      return full(t);
    },
  ],
  [
    'POST',
    '/admin/card-templates/:id/translation',
    (p, b) => {
      const t = need(templates.get(Number(p.id)), 'CARD_NOT_FOUND');
      const l = b.lang as TranslatedLang;
      if (b.checked && missing(t)[l] > 0) fail('TRANSLATION_INCOMPLETE', 409);
      t.checked[l] = !!b.checked;
      if (b.reviewer !== undefined) t.trReviewer = b.reviewer || null;
      t.trOverride = undefined;
      return full(t);
    },
  ],
  [
    'POST',
    '/admin/card-templates/:id/images',
    (p, body, qs) => {
      const t = need(templates.get(Number(p.id)), 'CARD_NOT_FOUND');
      editable(t);
      const file = body instanceof FormData ? body.get('image') : null;
      if (!(file instanceof Blob)) fail('IMAGE_INVALID');
      const url = URL.createObjectURL(file as Blob);
      const slot = qs.get('slot') ?? 'art';
      if (slot === 'art') t.art_url = url;
      else if (slot !== 'item') t.slots[slot] = url;
      if (slot !== 'item') resetApproval(t);
      return { url, width: null, height: null, template: full(t) };
    },
  ],
  [
    'DELETE',
    '/admin/card-templates/:id/images/:slot',
    (p) => {
      const t = need(templates.get(Number(p.id)), 'CARD_NOT_FOUND');
      editable(t);
      if (p.slot === 'art') t.art_url = null;
      else delete t.slots[p.slot];
      resetApproval(t);
      return full(t);
    },
  ],
];
