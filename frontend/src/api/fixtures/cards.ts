// Fixture: GET /me/cards (Collection), GET /cards/:id (CardDetail), GET/POST /cards/:id/quiz (BonusQuiz) with the
// design's sample values: Collection.dc.html (season 1, 8/25: stations 7 ถังทอง 1,750 epic · 8 ปาล์มเจ้าเมืองถลาง 2,000
// legend · 9 พลูช้าง 1,500 rare, explore 1/3, knowledge 4/9, royal 0/4), CardDetail.dc.html (card 7, got on 14 Feb,
// level 9/10, "spines are reduced leaves") and BonusQuiz.dc.html (พลูช้าง → vanilla / pepper / betel / coffee, +20).
// Templates, names and numbers follow database/seed.sql. Owned card ids (user_cards.id): station cards = the station
// number (/cards/7 = ถังทอง, /cards/9 = พลูช้าง), other kinds = 100 + template id.
import { DEFAULT_SETTINGS, atkFor } from '@bcq/shared';
import type {
  CardDetailResponse,
  CardKind,
  CardView,
  CollectionResponse,
  I18nText,
  Lang,
  QuizAnswerResponse,
  QuizQuestion,
  SeasonListItem,
  ShowcaseResponse,
  Tier,
} from '@bcq/shared';
import { IMG } from '@/assets/manifest';
import { currentLang } from '@/i18n';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

interface Tpl {
  id: number;
  kind: CardKind;
  no: string;
  station: number | null;
  name: I18nText;
  sci: string;
  status: string | null;
  cites: string | null;
  element: 'forest' | 'water' | 'dry' | null;
  art: string | null;
  fact?: I18nText;
  /** "where to find it" (plants.location_th) */
  location: I18nText;
}

// seed.sql card_templates (season 1) + plants
const TPLS: Tpl[] = [
  {
    id: 25,
    kind: 'hero',
    no: 'No.01/10',
    station: 1,
    name: { th: 'เขนงนายพราน (หม้อข้าวหม้อแกงลิง)', en: 'Tropical pitcher plant' },
    sci: 'Nepenthes mirabilis',
    status: 'LC',
    cites: 'II',
    element: 'water',
    art: null,
    location: { th: 'สถานี 1 โรงเรือนพืชกินแมลง' },
  },
  {
    id: 24,
    kind: 'hero',
    no: 'No.02/10',
    station: 2,
    name: { th: 'หญ้าถอดบ้อง', en: 'Horsetail' },
    sci: 'Equisetum diffusum',
    status: 'LC',
    cites: null,
    element: 'water',
    art: null,
    location: { th: 'สถานี 2 โรงเรือนไม้ใบ' },
  },
  {
    id: 23,
    kind: 'hero',
    no: 'No.03/10',
    station: 3,
    name: { th: 'ฝ้าย', en: 'Cotton', zh: '棉花' },
    sci: 'Gossypium herbaceum',
    status: null,
    cites: null,
    element: 'dry',
    art: null,
    location: { th: 'สถานี 3 โรงเรือนพฤกษศาสตร์พื้นบ้าน' },
  },
  {
    id: 22,
    kind: 'hero',
    no: 'No.04/10',
    station: 4,
    name: { th: 'กระแจะ (ทานาคา)', en: 'Thanaka' },
    sci: 'Naringi crenulata',
    status: 'LC',
    cites: null,
    element: 'forest',
    art: null,
    location: { th: 'สถานี 4 โรงเรือนพืชสมุนไพร' },
  },
  {
    id: 26,
    kind: 'hero',
    no: 'No.05/10',
    station: 5,
    name: { th: 'สับปะรดสี', en: 'Bromeliad', zh: '凤梨' },
    sci: 'Bromeliaceae',
    status: null,
    cites: null,
    element: 'forest',
    art: null,
    location: { th: 'สถานี 5 โรงเรือนวงศ์สับปะรด' },
  },
  {
    id: 21,
    kind: 'heritage',
    no: 'No.06/10',
    station: 6,
    name: { th: 'บัวควีนสิริกิติ์', en: 'Queen Sirikit water lily', zh: '诗丽吉王后睡莲' },
    sci: "Nymphaea 'Queen Sirikit'",
    status: null,
    cites: null,
    element: null,
    art: null,
    location: { th: 'สถานี 6 โรงเรือนบัว' },
  },
  {
    id: 4,
    kind: 'hero',
    no: 'No.07/10',
    station: 7,
    name: { th: 'ถังทอง', en: 'Golden barrel cactus', zh: '金琥' },
    sci: 'Kroenleinia grusonii',
    status: 'EN',
    cites: 'II',
    element: 'dry',
    art: IMG.card_golden_barrel,
    fact: { th: 'มีสันนูน 21–37 สัน หนามสีเหลืองทอง' },
    location: { th: 'สถานี 7 พืชทนแล้ง', en: 'Station 7, Desert plants', zh: '第7站，耐旱植物' },
  },
  {
    id: 12,
    kind: 'hero',
    no: 'No.08/10',
    station: 8,
    name: { th: 'ปาล์มเจ้าเมืองถลาง', en: 'Kerriodoxa palm', zh: '白象棕' },
    sci: 'Kerriodoxa elegans',
    status: 'EN',
    cites: null,
    element: 'forest',
    art: IMG.card_kerriodoxa_palm,
    fact: { th: 'ปาล์มถิ่นเดียวของไทย ใต้ใบมีนวลขาวเงิน' },
    location: { th: 'สถานี 8 ป่าดิบชื้น', en: 'Station 8, Rainforest', zh: '第8站，热带雨林' },
  },
  {
    id: 13,
    kind: 'hero',
    no: 'No.09/10',
    station: 9,
    name: { th: 'พลูช้าง', en: 'Siamese vanilla', zh: '暹罗香荚兰' },
    sci: 'Vanilla siamensis',
    status: null,
    cites: 'II',
    element: 'forest',
    art: IMG.card_vanilla_siamensis,
    fact: { th: 'กล้วยไม้เถา ญาติในป่าของวานิลลาการค้า' },
    location: { th: 'สถานี 9 กล้วยไม้', en: 'Station 9, Orchids', zh: '第9站，兰花' },
  },
  {
    id: 16,
    kind: 'hero',
    no: 'No.10/10',
    station: 10,
    name: { th: 'บัวกระด้ง', en: 'Giant water lily', zh: '亚马逊王莲' },
    sci: 'Victoria amazonica',
    status: 'LC',
    cites: null,
    element: 'water',
    art: IMG.card_victoria_lily,
    location: { th: 'สถานี 10 โรงเรือนไม้น้ำและผีเสื้อ' },
  },
  {
    id: 3,
    kind: 'explorer',
    no: 'E1/03',
    station: null,
    name: { th: 'หญ้าต้น', en: 'Grass tree', zh: '黄脂木' },
    sci: 'Xanthorrhoea glauca',
    status: 'LC',
    cites: null,
    element: 'dry',
    art: null,
    location: { th: 'หน้าโรงเรือนพืชสมุนไพร (4)' },
  },
  {
    id: 20,
    kind: 'explorer',
    no: 'E2/03',
    station: null,
    name: { th: 'ปรงเขาชะเมา', en: 'Khao Chamao cycad' },
    sci: 'Cycas chamaoensis',
    status: 'EN',
    cites: 'II',
    element: 'dry',
    art: null,
    location: { th: 'บริเวณน้ำพุ' },
  },
  {
    id: 19,
    kind: 'explorer',
    no: 'E3/03',
    station: null,
    name: { th: 'เสม็ดขาว', en: 'Cajeput tree' },
    sci: 'Melaleuca cajuputi',
    status: 'LC',
    cites: null,
    element: 'water',
    art: null,
    location: { th: 'บริเวณน้ำพุ' },
  },
  {
    id: 5,
    kind: 'knowledge',
    no: 'K1/09',
    station: null,
    name: { th: 'ต้นซิกแซก', en: 'Zigzag plant' },
    sci: 'Decarya madagascariensis',
    status: 'NT',
    cites: 'II',
    element: null,
    art: null,
    location: { th: 'สถานี 7' },
  },
  {
    id: 6,
    kind: 'knowledge',
    no: 'K2/09',
    station: null,
    name: { th: 'กุหลาบพุกาม', en: 'Wax rose' },
    sci: 'Pereskia bleo',
    status: 'LC',
    cites: 'II',
    element: null,
    art: null,
    location: { th: 'สถานี 7' },
  },
  {
    id: 8,
    kind: 'knowledge',
    no: 'K3/09',
    station: null,
    name: { th: 'แคสันติสุข' },
    sci: 'Santisukia kerrii',
    status: 'VU (TH)',
    cites: null,
    element: null,
    art: null,
    location: { th: 'สถานี 7' },
  },
  {
    id: 9,
    kind: 'knowledge',
    no: 'K4/09',
    station: null,
    name: { th: 'ใบสีทอง', en: 'Golden-leaved bauhinia', zh: '金叶羊蹄甲' },
    sci: 'Phanera aureifolia',
    status: 'EN',
    cites: null,
    element: null,
    art: IMG.card_phanera_golden_leaf,
    location: { th: 'สถานี 8' },
  },
  {
    id: 10,
    kind: 'knowledge',
    no: 'K5/09',
    station: null,
    name: { th: 'ปาล์มบังสูรย์', en: 'Joey palm' },
    sci: 'Johannesteijsmannia altifrons',
    status: 'VU (TH)',
    cites: null,
    element: null,
    art: null,
    location: { th: 'สถานี 8' },
  },
  {
    id: 11,
    kind: 'knowledge',
    no: 'K6/09',
    station: null,
    name: { th: 'กล้วยศรีนรา', en: 'Sri Nara banana' },
    sci: 'Musa gracilis',
    status: 'LC',
    cites: null,
    element: null,
    art: null,
    location: { th: 'สถานี 8' },
  },
  {
    id: 15,
    kind: 'knowledge',
    no: 'K7/09',
    station: null,
    name: { th: 'ห่อข้าวสีดา', en: 'Crown staghorn fern' },
    sci: 'Platycerium coronarium',
    status: 'LC',
    cites: null,
    element: null,
    art: null,
    location: { th: 'สถานี 9' },
  },
  {
    id: 17,
    kind: 'knowledge',
    no: 'K8/09',
    station: null,
    name: { th: 'ปรงทอง', en: 'Golden leather fern' },
    sci: 'Acrostichum aureum',
    status: 'LC',
    cites: null,
    element: null,
    art: null,
    location: { th: 'สถานี 10' },
  },
  {
    id: 18,
    kind: 'knowledge',
    no: 'K9/09',
    station: null,
    name: { th: 'เตยด่าง', en: 'Variegated screw pine' },
    sci: 'Pandanus tectorius',
    status: 'LC',
    cites: null,
    element: null,
    art: null,
    location: { th: 'สถานี 10' },
  },
  {
    id: 1,
    kind: 'heritage',
    no: 'H1/04',
    station: null,
    name: { th: 'กุหลาบควีนสิริกิติ์', en: 'Queen Sirikit rose' },
    sci: "Rosa 'Queen Sirikit'",
    status: null,
    cites: null,
    element: null,
    art: null,
    location: { th: 'แปลงกุหลาบ (กลางแจ้ง)' },
  },
  {
    id: 2,
    kind: 'heritage',
    no: 'H2/04',
    station: null,
    name: { th: 'ดอนญ่าควีนสิริกิติ์', en: 'Queen Sirikit mussaenda' },
    sci: "Mussaenda 'Queen Sirikit'",
    status: null,
    cites: null,
    element: null,
    art: null,
    location: { th: 'หน้าทางเข้าโรงเรือน' },
  },
  {
    id: 7,
    kind: 'heritage',
    no: 'H3/04',
    station: null,
    name: { th: 'โมกราชินี' },
    sci: 'Wrightia sirikitiae',
    status: 'EN',
    cites: null,
    element: null,
    art: null,
    location: { th: 'สถานี 7' },
  },
  {
    id: 14,
    kind: 'secret',
    no: 'S1/01',
    station: null,
    name: { th: 'ว่านกีบแรด', en: 'King fern' },
    sci: 'Angiopteris evecta',
    status: 'LC',
    cites: null,
    element: null,
    art: null,
    location: { th: 'สถานี 9' },
  },
];

interface Owned {
  id: number;
  step: number | null;
  atk: number | null;
  tier: Tier;
  earnedAt: string;
  serial: string;
  didYouKnow?: I18nText;
}

// the player's cards (template id → user card)
const OWNED: Record<number, Owned> = {
  4: {
    id: 7,
    step: 9,
    atk: 1750,
    tier: 'epic',
    earnedAt: '2027-02-14T03:12:00Z',
    serial: 'BCQ27-07-000123',
    didYouKnow: {
      th: 'หนามคือใบที่ลดรูป ช่วยเก็บน้ำ',
      en: 'Spines are reduced leaves that save water',
      zh: '刺是退化的叶子，可减少水分流失',
    },
  },
  12: { id: 8, step: 10, atk: 2000, tier: 'legend', earnedAt: '2027-02-14T03:40:00Z', serial: 'BCQ27-08-000087' },
  13: { id: 9, step: 8, atk: 1500, tier: 'rare', earnedAt: '2027-02-14T04:05:00Z', serial: 'BCQ27-09-000101' },
  3: { id: 103, step: 5, atk: 750, tier: 'common', earnedAt: '2027-02-14T02:50:00Z', serial: 'BCQ27-E1-000044' },
  5: { id: 105, step: null, atk: null, tier: 'common', earnedAt: '2027-02-14T03:20:00Z', serial: 'BCQ27-K1-000210' },
  9: { id: 109, step: null, atk: null, tier: 'common', earnedAt: '2027-02-14T03:30:00Z', serial: 'BCQ27-K4-000198' },
  15: { id: 115, step: null, atk: null, tier: 'common', earnedAt: '2027-02-14T04:10:00Z', serial: 'BCQ27-K7-000176' },
  17: { id: 117, step: null, atk: null, tier: 'common', earnedAt: '2027-02-14T04:30:00Z', serial: 'BCQ27-K8-000150' },
};

interface Quiz {
  q: I18nText;
  choices: Record<Lang, string[]>;
  answer: number;
}

// BonusQuiz.dc.html (พลูช้าง); ถังทอง's quiz is already answered (CardDetail design shows no quiz)
const QUIZ: Record<number, Quiz> = {
  13: {
    q: { th: 'พลูช้างเป็นญาติกับพืชอะไร?', en: 'Siamese vanilla is related to…?', zh: '暹罗香荚兰是哪种植物的亲戚？' },
    choices: {
      th: ['วานิลลา', 'พริกไทย', 'พลู', 'กาแฟ'],
      en: ['Vanilla', 'Pepper', 'Betel', 'Coffee'],
      zh: ['香草', '胡椒', '蒌叶', '咖啡'],
    },
    answer: 0,
  },
  12: {
    q: { th: 'ปาล์มเจ้าเมืองถลางพบที่ไหน?', en: 'Where does the Kerriodoxa palm grow wild?', zh: '白象棕野生于哪里？' },
    choices: {
      th: ['ภาคใต้ของไทย', 'ทะเลทราย', 'ขั้วโลก', 'ภูเขาไฟ'],
      en: ['Southern Thailand', 'A desert', 'The poles', 'A volcano'],
      zh: ['泰国南部', '沙漠', '极地', '火山'],
    },
    answer: 0,
  },
  4: {
    q: { th: 'หนามของถังทองคืออะไร?', en: 'What are the spines of a golden barrel?', zh: '金琥的刺是什么？' },
    choices: {
      th: ['ใบที่ลดรูป', 'ราก', 'ดอก', 'เมล็ด'],
      en: ['Reduced leaves', 'Roots', 'Flowers', 'Seeds'],
      zh: ['退化的叶子', '根', '花', '种子'],
    },
    answer: 0,
  },
};
/** template id → { choice, correct } (module memory: resets on reload) */
const answered = new Map<number, { choice: number; correct: boolean }>([[4, { choice: 0, correct: true }]]);
let balance = 1940 + 150;

const SEASON = { id: 1, name: { th: 'ฤดูกาล 1', en: 'Season 1', zh: '第1赛季' } };
const pick = (t: I18nText | undefined, l: Lang) => (t ? (t[l] ?? t.th ?? '') : '');
const STATION_LABEL: Record<Lang, (n: number) => string> = {
  th: (n) => `สถานี ${n}`,
  en: (n) => `Station ${n}`,
  zh: (n) => `第${n}站`,
};

function view(t: Tpl, o: Owned | null, lang: Lang): CardView {
  const heritage = t.kind === 'heritage';
  return {
    id: o?.id,
    templateId: t.id,
    kind: t.kind,
    cardName: pick(t.name, lang),
    sci: t.sci,
    status: t.status,
    cites: t.cites,
    station: t.station
      ? pick(t.location, lang).length > STATION_LABEL[lang](t.station).length + 1
        ? pick(t.location, lang)
        : STATION_LABEL[lang](t.station)
      : pick(t.location, lang),
    fact: t.fact?.[lang],
    tier: heritage ? 'heritage' : (o?.tier ?? 'seedling'),
    atk: heritage ? null : (o?.atk ?? null),
    step: o?.step ?? null,
    no: t.no,
    art: t.art,
    element: t.element,
    serial: o?.serial,
    earnedAt: o?.earnedAt,
    seasonName: pick(SEASON.name, lang),
    back: o
      ? {
          status: [t.status, t.cites ? `CITES ${t.cites}` : null].filter(Boolean).join(', ') || undefined,
          location: pick(t.location, lang),
          didYouKnow: pick(o.didYouKnow, lang) || undefined,
        }
      : undefined,
  };
}

/** first page: the design's two cards beside the mascot (พลูช้าง rare, ปาล์มเจ้าเมืองถลาง legend), same every time */
function showcase(): ShowcaseResponse {
  const lang = currentLang();
  const atk = (step: number) => atkFor(step, 'medium', DEFAULT_SETTINGS.atk_table);
  const show = (id: number, art: string, step: number, tier: Tier): CardView => {
    const t = TPLS.find((x) => x.id === id)!;
    return { ...view({ ...t, art }, null, lang), tier, step, atk: atk(step), back: undefined };
  };
  return { cards: [show(13, IMG.card_vanilla_siamensis, 7, 'rare'), show(12, IMG.card_kerriodoxa_palm, 10, 'legend')] };
}

function collection(season: string | null): CollectionResponse {
  if (season && Number(season) !== SEASON.id) throw new ApiError('SEASON_NOT_FOUND', 404);
  const lang = currentLang();
  const cards = TPLS.map((t) => {
    const o = OWNED[t.id] ?? null;
    return { ...view(t, o, lang), owned: !!o, station_id: t.station, template_id: t.id };
  });
  return { season: SEASON, cards, owned: cards.filter((c) => c.owned).length, total: cards.length };
}

function byCardId(id: string): { t: Tpl; o: Owned } {
  const entry = Object.entries(OWNED).find(([, o]) => String(o.id) === id);
  const t = entry && TPLS.find((x) => x.id === Number(entry[0]));
  if (!entry || !t) throw new ApiError('CARD_NOT_FOUND', 404);
  return { t, o: entry[1] };
}

function quizState(tplId: number): CardDetailResponse['quiz'] {
  const a = answered.get(tplId);
  return { available: !!QUIZ[tplId] && !a, answered: !!a, correct: a ? a.correct : null };
}

export function quizOpenForCard(cardId: number): boolean {
  const entry = Object.entries(OWNED).find(([, o]) => String(o.id) === String(cardId));
  return entry ? quizState(Number(entry[0])).available : false;
}

function detail(id: string): CardDetailResponse {
  const { t, o } = byCardId(id);
  const share = `${location.origin}/api/share/card/${id}`;
  return {
    card: view(t, o, currentLang()),
    station_id: t.station,
    template_id: t.id,
    quiz: quizState(t.id),
    share: { image: `${share}.png`, page: share },
  };
}

function question(id: string): QuizQuestion {
  const { t } = byCardId(id);
  const q = QUIZ[t.id];
  if (!q) throw new ApiError('QUIZ_NOT_FOUND', 404);
  if (answered.has(t.id)) throw new ApiError('QUIZ_ALREADY_ANSWERED', 409);
  const lang = currentLang();
  return { template_id: t.id, q: pick(q.q, lang), choices: q.choices[lang], gp: DEFAULT_SETTINGS.gp_sources.quiz };
}

function answer(id: string, body: { choice?: number }): QuizAnswerResponse {
  const { t } = byCardId(id);
  const q = QUIZ[t.id];
  if (!q) throw new ApiError('QUIZ_NOT_FOUND', 404);
  const choice = Number(body?.choice);
  if (!Number.isInteger(choice) || choice < 0 || choice >= q.choices.th.length) throw new ApiError('VALIDATION', 400);
  if (answered.has(t.id)) throw new ApiError('QUIZ_ALREADY_ANSWERED', 409);
  const correct = choice === q.answer;
  answered.set(t.id, { choice, correct });
  const gp = correct ? DEFAULT_SETTINGS.gp_sources.quiz : 0;
  balance += gp;
  return { correct, answer: q.answer, gp_awarded: gp, gp_balance: balance };
}

export const routes: FixtureRoute[] = [
  [
    'GET',
    '/seasons',
    (): SeasonListItem[] => [
      {
        id: SEASON.id,
        name: pick(SEASON.name, currentLang()),
        status: 'live',
        starts_at: '2026-11-30T17:00:00.000Z',
        ends_at: '2027-03-31T16:59:59.000Z',
      },
    ],
  ],
  ['GET', '/cards/showcase', (): ShowcaseResponse => showcase()],
  ['GET', '/me/cards', (_p, _b, qs) => collection(qs.get('season'))],
  ['GET', '/cards/:id', (p) => detail(p.id)],
  ['GET', '/cards/:id/quiz', (p) => question(p.id)],
  ['POST', '/cards/:id/quiz', (p, body) => answer(p.id, body)],
];
