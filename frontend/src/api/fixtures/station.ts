// Fixture: GET /stations/:id/brief (Station, GameIntro / Intro01–10) and GET /signs/:plantId (SignScan), answered
// with the design's sample values (Station.dc.html station 9, GameIntro.dc.html per-station mascots, SignScan.dc.html
// plant 9 "ใบสีทอง" · sign 7/25 · +10). Names / facts / plants follow database/seed.sql. GET /stations is fixtures/walk.ts.
import { DEFAULT_SETTINGS } from '@bcq/shared';
import type {
  CardView,
  GameId,
  I18nText,
  Lang,
  MascotId,
  Mode,
  PlantContent,
  SignView,
  StationBrief,
  StationView,
  Tier,
} from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { currentLang } from '@/i18n';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

interface FxStation {
  name: I18nText;
  game: GameId;
  fallback: GameId;
  mascot: MascotId;
  plantId: number;
}

// seed.sql stations + GameIntro.dc.html mascots
const STATIONS: Record<number, FxStation> = {
  1: {
    name: { th: 'พืชกินแมลง', en: 'Carnivorous Plants', zh: '食虫植物' },
    game: 'pitcher',
    fallback: 'fb_quiz',
    mascot: 'pruk',
    plantId: 25,
  },
  2: {
    name: { th: 'ไม้ใบ', en: 'Foliage Plants', zh: '观叶植物' },
    game: 'leafseeker',
    fallback: 'fb_spotdiff',
    mascot: 'pruk',
    plantId: 24,
  },
  3: {
    name: { th: 'พฤกษศาสตร์พื้นบ้าน', en: 'Ethnobotany', zh: '民族植物' },
    game: 'cottoncatch',
    fallback: 'fb_quiz',
    mascot: 'cattleya',
    plantId: 23,
  },
  4: {
    name: { th: 'พืชสมุนไพร', en: 'Medicinal Plants', zh: '药用植物' },
    game: 'folkswipe',
    fallback: 'fb_planthome',
    mascot: 'cattleya',
    plantId: 22,
  },
  5: {
    name: { th: 'วงศ์สับปะรด', en: 'Bromeliads', zh: '凤梨科' },
    game: 'pipes',
    fallback: 'fb_planthome',
    mascot: 'chompu',
    plantId: 26,
  },
  6: {
    name: { th: 'บัว', en: 'Lotuses & Water Lilies', zh: '莲花' },
    game: 'lotuspuzzle',
    fallback: 'fb_quiz',
    mascot: 'bua',
    plantId: 21,
  },
  7: {
    name: { th: 'พืชทนแล้ง', en: 'Arid Plants', zh: '耐旱植物' },
    game: 'rootmaze',
    fallback: 'fb_camwater',
    mascot: 'kulab',
    plantId: 4,
  },
  8: {
    name: { th: 'ป่าดิบชื้น', en: 'Tropical Rainforest', zh: '热带雨林' },
    game: 'rainforest_ar',
    fallback: 'fb_rainforest',
    mascot: 'pruk',
    plantId: 12,
  },
  9: {
    name: { th: 'กล้วยไม้', en: 'Orchids', zh: '兰花' },
    game: 'pollinator',
    fallback: 'fb_orchidmatch',
    mascot: 'cattleya',
    plantId: 13,
  },
  10: {
    name: { th: 'พรรณไม้น้ำและผีเสื้อ', en: 'Aquatic Plant & Butterfly', zh: '水生植物与蝴蝶' },
    game: 'butterfly_ar',
    fallback: 'fb_frog',
    mascot: 'bua',
    plantId: 16,
  },
};

interface FxPlant {
  name: I18nText;
  sci: string;
  status: string | null;
  cites: string | null;
  element: 'forest' | 'water' | 'dry' | null;
  kind: CardView['kind'];
  no: string;
  art: string | null;
  /** station where it grows (where to find it) */
  station: number | null;
  fact?: string;
}

// seed.sql plants: the 10 station cards + the sign plants (knowledge / heritage)
const PLANTS: Record<number, FxPlant> = {
  1: {
    name: { th: 'กุหลาบควีนสิริกิติ์', en: 'Queen Sirikit rose' },
    sci: "Rosa 'Queen Sirikit'",
    status: null,
    cites: null,
    element: null,
    kind: 'heritage',
    no: 'H1/04',
    art: null,
    station: null,
  },
  2: {
    name: { th: 'ดอนญ่าควีนสิริกิติ์', en: 'Queen Sirikit mussaenda' },
    sci: "Mussaenda 'Queen Sirikit'",
    status: null,
    cites: null,
    element: null,
    kind: 'heritage',
    no: 'H2/04',
    art: null,
    station: null,
  },
  4: {
    name: { th: 'ถังทอง', en: 'Golden barrel cactus', zh: '金琥' },
    sci: 'Kroenleinia grusonii',
    status: 'EN',
    cites: 'II',
    element: 'dry',
    kind: 'hero',
    no: 'No.07/10',
    art: IMG.card_golden_barrel,
    station: 7,
    fact: 'มีสันนูน 21–37 สัน หนามสีเหลืองทอง',
  },
  5: {
    name: { th: 'ต้นซิกแซก', en: 'Zigzag plant' },
    sci: 'Decarya madagascariensis',
    status: 'NT',
    cites: 'II',
    element: null,
    kind: 'knowledge',
    no: 'K1/09',
    art: null,
    station: 7,
  },
  6: {
    name: { th: 'กุหลาบพุกาม', en: 'Wax rose' },
    sci: 'Pereskia bleo',
    status: 'LC',
    cites: 'II',
    element: null,
    kind: 'knowledge',
    no: 'K2/09',
    art: null,
    station: 7,
  },
  7: {
    name: { th: 'โมกราชินี' },
    sci: 'Wrightia sirikitiae',
    status: 'EN',
    cites: null,
    element: null,
    kind: 'heritage',
    no: 'H3/04',
    art: null,
    station: 7,
  },
  8: {
    name: { th: 'แคสันติสุข' },
    sci: 'Santisukia kerrii',
    status: 'VU',
    cites: null,
    element: null,
    kind: 'knowledge',
    no: 'K3/09',
    art: null,
    station: 7,
  },
  // SignScan.dc.html: "ใบสีทอง" No.09/25, element ป่า, station 8, ATK 0, tier common
  9: {
    name: { th: 'ใบสีทอง', en: 'Golden-leaved bauhinia', zh: '金叶羊蹄甲' },
    sci: 'Phanera aureifolia',
    status: 'EN',
    cites: null,
    element: 'forest',
    kind: 'knowledge',
    no: 'No.09/25',
    art: IMG.card_phanera_golden_leaf,
    station: 8,
  },
  10: {
    name: { th: 'ปาล์มบังสูรย์', en: 'Joey palm' },
    sci: 'Johannesteijsmannia altifrons',
    status: 'VU',
    cites: null,
    element: null,
    kind: 'knowledge',
    no: 'K5/09',
    art: null,
    station: 8,
  },
  11: {
    name: { th: 'กล้วยศรีนรา', en: 'Sri Nara banana' },
    sci: 'Musa gracilis',
    status: 'LC',
    cites: null,
    element: null,
    kind: 'knowledge',
    no: 'K6/09',
    art: null,
    station: 8,
  },
  12: {
    name: { th: 'ปาล์มเจ้าเมืองถลาง', en: 'Kerriodoxa palm', zh: '白象棕' },
    sci: 'Kerriodoxa elegans',
    status: 'EN',
    cites: null,
    element: 'forest',
    kind: 'hero',
    no: 'No.08/10',
    art: IMG.card_kerriodoxa_palm,
    station: 8,
    fact: 'ปาล์มถิ่นเดียวของไทย ใต้ใบมีนวลขาวเงิน',
  },
  13: {
    name: { th: 'พลูช้าง', en: 'Siamese vanilla', zh: '暹罗香荚兰' },
    sci: 'Vanilla siamensis',
    status: null,
    cites: 'II',
    element: 'forest',
    kind: 'hero',
    no: 'No.09/10',
    art: IMG.card_vanilla_siamensis,
    station: 9,
    fact: 'กล้วยไม้เถา ญาติในป่าของวานิลลาการค้า',
  },
  15: {
    name: { th: 'ห่อข้าวสีดา', en: 'Crown staghorn fern' },
    sci: 'Platycerium coronarium',
    status: 'LC',
    cites: null,
    element: null,
    kind: 'knowledge',
    no: 'K7/09',
    art: null,
    station: 9,
  },
  16: {
    name: { th: 'บัวกระด้ง', en: 'Giant water lily', zh: '亚马逊王莲' },
    sci: 'Victoria amazonica',
    status: 'LC',
    cites: null,
    element: 'water',
    kind: 'hero',
    no: 'No.10/10',
    art: IMG.card_victoria_lily,
    station: 10,
    fact: 'ใบกว้าง 1.5–2 เมตร ใหญ่ที่สุดในโลกของบัว',
  },
  17: {
    name: { th: 'ปรงทอง', en: 'Golden leather fern' },
    sci: 'Acrostichum aureum',
    status: 'LC',
    cites: null,
    element: null,
    kind: 'knowledge',
    no: 'K8/09',
    art: null,
    station: 10,
  },
  18: {
    name: { th: 'เตยด่าง', en: 'Variegated screw pine' },
    sci: 'Pandanus tectorius',
    status: 'LC',
    cites: null,
    element: null,
    kind: 'knowledge',
    no: 'K9/09',
    art: null,
    station: 10,
  },
  21: {
    name: { th: 'บัวควีนสิริกิติ์', en: 'Queen Sirikit water lily', zh: '诗丽吉王后睡莲' },
    sci: "Nymphaea 'Queen Sirikit'",
    status: null,
    cites: null,
    element: null,
    kind: 'heritage',
    no: 'No.06/10',
    art: IMG.card_s6_waterlily,
    station: 6,
  },
  22: {
    name: { th: 'กระแจะ (ทานาคา)', en: 'Thanaka' },
    sci: 'Naringi crenulata',
    status: 'LC',
    cites: null,
    element: 'forest',
    kind: 'hero',
    no: 'No.04/10',
    art: IMG.card_s4_thanaka,
    station: 4,
  },
  23: {
    name: { th: 'ฝ้าย', en: 'Cotton', zh: '棉花' },
    sci: 'Gossypium herbaceum',
    status: null,
    cites: null,
    element: 'dry',
    kind: 'hero',
    no: 'No.03/10',
    art: IMG.card_s3_cotton,
    station: 3,
  },
  24: {
    name: { th: 'หญ้าถอดบ้อง', en: 'Horsetail' },
    sci: 'Equisetum diffusum',
    status: 'LC',
    cites: null,
    element: 'water',
    kind: 'hero',
    no: 'No.02/10',
    art: IMG.card_s2_horsetail,
    station: 2,
  },
  25: {
    name: { th: 'เขนงนายพราน', en: 'Tropical pitcher plant' },
    sci: 'Nepenthes mirabilis',
    status: 'LC',
    cites: 'II',
    element: 'water',
    kind: 'hero',
    no: 'No.01/10',
    art: IMG.card_s1_nepenthes,
    station: 1,
  },
  26: {
    name: { th: 'สับปะรดสี', en: 'Bromeliad', zh: '凤梨' },
    sci: 'Bromeliaceae',
    status: null,
    cites: null,
    element: 'forest',
    kind: 'hero',
    no: 'No.05/10',
    art: IMG.card_s5_bromeliad,
    station: 5,
  },
};

// seed.sql card_templates.station_facts (only station 9 has them in the seed)
const FACTS: Record<number, Record<Lang, string[]>> = {
  9: {
    th: ['กลีบปากกล้วยไม้เป็นที่เกาะของแมลง', 'วานิลลานอกถิ่นเดิมต้องผสมเกสรด้วยมือ', 'พลูช้างเป็นพืชคุ้มครองตาม CITES'],
    en: [
      "An orchid's lip is a landing pad for insects",
      'Vanilla grown far from home is hand-pollinated',
      'Siamese vanilla is protected by CITES',
    ],
    zh: ['兰花的唇瓣是昆虫的落脚点', '原产地以外的香草需人工授粉', '暹罗香荚兰受CITES保护'],
  },
};

const STATION_LABEL: Record<Lang, (n: number) => string> = {
  th: (n) => `สถานี ${n}`,
  en: (n) => `Station ${n}`,
  zh: (n) => `第${n}站`,
};
const pick = (t: I18nText, l: Lang) => t[l] ?? t.th ?? '';
const MODE: Mode = 'medium';

function card(p: FxPlant, lang: Lang, tier: Tier, atk: number | null, stationName?: I18nText): CardView {
  return {
    kind: p.kind,
    cardName: pick(p.name, lang),
    sci: p.sci,
    status: p.status,
    cites: p.cites,
    station: p.station
      ? STATION_LABEL[lang](p.station) +
        (stationName ? `${lang === 'th' ? ' ' : lang === 'en' ? ', ' : '，'}${pick(stationName, lang)}` : '')
      : undefined,
    fact: lang === 'th' ? p.fact : undefined,
    tier,
    atk,
    no: p.no,
    art: p.art,
    element: p.element,
  };
}

function plantContent(id: number, p: FxPlant, facts: string[]): PlantContent {
  return { plantId: id, name: '', scientific: p.sci, element: p.element, art: p.art, facts };
}

function brief(id: number): StationBrief {
  const s = STATIONS[id];
  if (!s) throw new ApiError('NOT_FOUND', 404);
  const lang = currentLang();
  const p = PLANTS[s.plantId];
  const station: StationView = {
    id,
    name: s.name,
    lat: null,
    lng: null,
    active: true,
    closed_reason: null,
    game: s.game,
    fallback_game: s.fallback,
    force_fallback: false,
    mascot: s.mascot,
    plant: { id: s.plantId, name: p.name, scientific: p.sci, art: p.art },
  };
  const facts = FACTS[id] ?? { th: [], en: [], zh: [] };
  const content = (l: Lang) => ({ ...plantContent(s.plantId, p, facts[l]), name: pick(p.name, l) });
  return {
    station,
    card: card(p, lang, p.kind === 'heritage' ? 'heritage' : 'common', null, s.name),
    facts,
    mascot: s.mascot,
    mascot_lines: null,
    mode: MODE,
    params: DEFAULT_SETTINGS.difficulty[s.game]?.[MODE] ?? {},
    fallback_params: DEFAULT_SETTINGS.difficulty[s.fallback]?.[MODE] ?? {},
    config_version: 1,
    plant: { th: content('th'), en: content('en'), zh: content('zh') },
    intro: null,
    progress: {
      station_id: id,
      state: 'ready',
      best_step: null,
      plays_today: 0,
      plays_left: DEFAULT_SETTINGS.replays_per_day,
      // just checked in (Scanner → Station): token valid for checkin_token_minutes
      checkin: {
        token: `fixture-${id}`,
        expires_at: new Date(Date.now() + DEFAULT_SETTINGS.checkin_token_minutes * 60_000).toISOString(),
      },
    },
  };
}

/** SignView + the "sign 7/25" counter of the design (SignView.signs_scanned / signs_total) */
function sign(plantId: number): SignView & { signs_scanned: number; signs_total: number } {
  const p = PLANTS[plantId];
  if (!p || (p.kind !== 'knowledge' && p.kind !== 'heritage')) throw new ApiError('NOT_FOUND', 404);
  const lang = currentLang();
  return {
    plant_id: plantId,
    card: {
      ...card(p, lang, p.kind === 'heritage' ? 'heritage' : 'common', p.kind === 'heritage' ? null : 0),
      fact: '',
    },
    scanned_before: false,
    gp_awarded: 10,
    station_id: p.station,
    signs_scanned: 7,
    signs_total: 25,
  };
}

export const routes: FixtureRoute[] = [
  ['GET', '/stations/:id/brief', (p) => brief(Number(p.id))],
  ['GET', '/signs/:plantId', (p) => sign(Number(p.plantId))],
];
