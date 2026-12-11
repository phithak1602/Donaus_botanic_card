// Fixture: back office (AdminLogin, AdminStations, AdminQRPrint). Sample values from the designs:
// staff "สมหญิง ใจดี · ผู้ดูแลระบบ" (somying@example.org), QR day 4 ธ.ค. 2569 (2026-12-04), station table of
// AdminStations (8 forced to its fallback "คนแน่น", 10 closed "ซ่อมทางเดิน"), coordinates of stations 1/7/10.
// The outdoor magnifier (design row ◇) comes from GET /admin/explore-spots: the 3 spots of the design's coordinate
// table (หญ้าต้น, เสม็ดขาว, ปรงเขาชะเมา · 25 m), open, 3 players today at E1.
// Login: any password except "wrong" (401 LOGIN_FAILED) or "limit" (429). State lives for the browser tab.
import {
  FALLBACK_GAMES,
  type AdminExploreSpot,
  type AdminExploreSpotPatch,
  type AdminExploreSpotsResponse,
  type AdminStationPatch,
  type AdminStationRow,
  type GameId,
  type MascotId,
  type QrPrintRow,
  type StaffMe,
} from '@bcq/shared';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

const ADMIN: StaffMe = { id: 1, username: 'somying@example.org', display_name: 'สมหญิง ใจดี', role: 'admin' };
/** a username starting with "staff" signs in as a garden staff account (role staff, no finance / settings) */
const STAFF: StaffMe = { id: 2, username: 'staff@example.org', display_name: 'สมชาย ขยันดี', role: 'staff' };
let me: StaffMe = ADMIN;
let signedIn = true;


/** fallback games allowed per station (05 "แทนสถานี"; the server sends them as fallback_options) */
const OPTIONS: Record<number, GameId[]> = {
  1: ['fb_quiz'],
  2: ['fb_quiz', 'fb_spotdiff'],
  3: ['fb_quiz'],
  4: ['fb_quiz', 'fb_planthome'],
  5: ['fb_quiz', 'fb_planthome'],
  6: ['fb_quiz'],
  7: ['fb_quiz', 'fb_camwater'],
  8: ['fb_quiz', 'fb_rainforest'],
  9: ['fb_quiz', 'fb_spotdiff', 'fb_orchidmatch'],
  10: ['fb_quiz', 'fb_frog', 'fb_lotusload'],
};

type Seed = [
  id: number,
  house: [string, string, string],
  game: GameId,
  fallback: GameId,
  force: boolean,
  now: number,
  today: number,
  reason: string | null,
  active: boolean,
  lat: number | null,
  lng: number | null,
  mascot: MascotId,
  plant: [string, string],
  change: AdminStationRow['plant_change'],
];

const SEED: Seed[] = [
  [
    1,
    ['พืชกินแมลง', 'Carnivorous', '食虫植物'],
    'pitcher',
    'fb_quiz',
    false,
    6,
    41,
    null,
    true,
    18.8872,
    98.86105,
    'pruk',
    ['เขนงนายพราน', 'Nepenthes mirabilis'],
    'fixed',
  ],
  [
    2,
    ['ไม้ใบ', 'Foliage', '观叶植物'],
    'leafseeker',
    'fb_spotdiff',
    false,
    4,
    37,
    null,
    true,
    18.88731,
    98.86122,
    'pruk',
    ['หญ้าถอดบ้อง', 'Equisetum debile'],
    'fixed',
  ],
  [
    3,
    ['พฤกษศาสตร์พื้นบ้าน', 'Ethnobotany', '民族植物'],
    'cottoncatch',
    'fb_quiz',
    false,
    9,
    45,
    null,
    true,
    18.88744,
    98.86131,
    'cattleya',
    ['ฝ้าย', 'Gossypium hirsutum'],
    'needs_art',
  ],
  [
    4,
    ['พืชสมุนไพร', 'Medicinal', '药用植物'],
    'folkswipe',
    'fb_planthome',
    false,
    5,
    39,
    null,
    true,
    18.88756,
    98.86139,
    'cattleya',
    ['ทานาคา', 'Hesperethusa crenulata'],
    'staff',
  ],
  [
    5,
    ['วงศ์สับปะรด', 'Bromeliads', '凤梨科'],
    'pipes',
    'fb_planthome',
    false,
    3,
    34,
    null,
    true,
    18.88763,
    98.86147,
    'chompu',
    ['สับปะรดสี', 'Aechmea fasciata'],
    'fixed',
  ],
  [
    6,
    ['บัว', 'Lotus', '莲花'],
    'lotuspuzzle',
    'fb_quiz',
    false,
    2,
    30,
    null,
    true,
    18.88771,
    98.86152,
    'bua',
    ['บัวควีนสิริกิติ์', 'Nymphaea "Queen Sirikit"'],
    'staff',
  ],
  [
    7,
    ['พืชทนแล้ง', 'Desert plants', '耐旱植物'],
    'rootmaze',
    'fb_camwater',
    false,
    11,
    52,
    null,
    true,
    18.88785,
    98.8616,
    'kulab',
    ['ถังทอง', 'Echinocactus grusonii'],
    'needs_art',
  ],
  [
    8,
    ['ป่าดิบชื้น', 'Rainforest', '热带雨林'],
    'rainforest_ar',
    'fb_rainforest',
    true,
    14,
    63,
    'คนแน่น · สลับเกมสำรอง',
    true,
    18.88806,
    98.86171,
    'pruk',
    ['ปาล์มเจ้าเมืองถลาง', 'Kerriodoxa elegans'],
    'staff',
  ],
  [
    9,
    ['กล้วยไม้', 'Orchids', '兰花'],
    'pollinator',
    'fb_orchidmatch',
    false,
    8,
    48,
    null,
    true,
    18.88828,
    98.86182,
    'cattleya',
    ['พลูช้าง', 'Scindapsus officinalis'],
    'staff',
  ],
  [
    10,
    ['ไม้น้ำและผีเสื้อ', 'Water plants & butterflies', '水生植物与蝴蝶'],
    'butterfly_ar',
    'fb_frog',
    false,
    0,
    12,
    'ซ่อมทางเดิน',
    false,
    18.8885,
    98.8619,
    'bua',
    ['บัวกระด้ง', 'Victoria amazonica'],
    'needs_art',
  ],
];

const stations: AdminStationRow[] = SEED.map(
  ([id, [th, en, zh], game, fallback, force, now, today, reason, active, lat, lng, mascot, [plant, sci], change]) => ({
    id,
    name: { th, en, zh },
    lat,
    lng,
    active,
    closed_reason: reason,
    game,
    fallback_game: fallback,
    force_fallback: force,
    mascot,
    plant: { id: id * 10, name: { th: plant }, scientific: sci, art: null },
    plant_change: change,
    checkins_today: today,
    updated_at: '2026-12-04T01:15:00.000Z',
    fallback_options: OPTIONS[id],
    active_now: now,
  }),
);

const MIN_RADIUS = 25;
const PLANTS: AdminExploreSpotsResponse['plant_options'] = [
  { id: 3, name_th: 'หญ้าต้น', scientific: 'Xanthorrhoea glauca', template_id: 3, card_no: 'E1/03', spot_id: 1 },
  { id: 20, name_th: 'ปรงเขาชะเมา', scientific: 'Cycas chamaoensis', template_id: 20, card_no: 'E2/03', spot_id: 2 },
  { id: 19, name_th: 'เสม็ดขาว', scientific: 'Melaleuca cajuputi', template_id: 19, card_no: 'E3/03', spot_id: 3 },
];
const spot = (id: number, code: string, plantId: number, lat: number, lng: number, plays: number, players: number): AdminExploreSpot => {
  const p = PLANTS.find((x) => x.id === plantId)!;
  return {
    id,
    code,
    plant: { id: p.id, name_th: p.name_th, scientific: p.scientific },
    lat,
    lng,
    radius_m: 25,
    effective_radius_m: 25,
    active: true,
    card: { template_id: p.template_id, card_no: p.card_no, review_status: 'approved', art: null },
    plays_today: plays,
    players_today: players,
    players_now: players,
  };
};
const spots: AdminExploreSpot[] = [
  spot(1, 'E1', 3, 18.88752, 98.86118, 4, 3),
  spot(2, 'E2', 20, 18.88826, 98.86251, 0, 0),
  spot(3, 'E3', 19, 18.8882, 98.8624, 0, 0),
];

/** bumped by a rotation: a new secret gives new signatures */
const secretGen: Record<number, number> = {};
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function sig(id: number): string {
  let h = 2166136261 ^ (id * 7919 + (secretGen[id] ?? 0) * 104729);
  let s = '';
  for (let i = 0; i < 16; i++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    s += B64[(h >>> 7) & 63];
  }
  return s;
}

function session() {
  if (!signedIn) throw new ApiError('NO_SESSION', 401);
}

function station(idParam: string) {
  const s = stations.find((x) => x.id === Number(idParam));
  if (!s) throw new ApiError('STATION_NOT_FOUND', 404);
  return s;
}

export const routes: FixtureRoute[] = [
  [
    'GET',
    '/admin/me',
    () => {
      session();
      return me;
    },
  ],
  [
    'POST',
    '/admin/auth/login',
    (_p, body: { username?: string; password?: string }) => {
      if (!body?.username || !body?.password) throw new ApiError('VALIDATION', 400);
      if (body.password === 'limit') throw new ApiError('RATE_LIMITED', 429);
      if (body.password === 'wrong') throw new ApiError('LOGIN_FAILED', 401);
      signedIn = true;
      me = /^staff/i.test(body.username) ? STAFF : ADMIN;
      return me;
    },
  ],
  [
    'POST',
    '/admin/auth/logout',
    () => {
      signedIn = false;
      return { ok: true };
    },
  ],
  [
    'GET',
    '/admin/stations',
    () => {
      session();
      return stations;
    },
  ],
  [
    'PATCH',
    '/admin/stations/:id',
    ({ id }, body: AdminStationPatch) => {
      session();
      const s = station(id);
      if (body.fallback_game && !(FALLBACK_GAMES as readonly string[]).includes(body.fallback_game))
        throw new ApiError('VALIDATION', 400);
      if (body.fallback_game && !OPTIONS[s.id].includes(body.fallback_game))
        throw new ApiError('FALLBACK_NOT_ALLOWED', 400);
      Object.assign(s, body);
      if (body.closed_reason === '') s.closed_reason = null;
      if (body.active === true && body.closed_reason === undefined) s.closed_reason = null;
      s.updated_at = new Date().toISOString();
      return s;
    },
  ],
  [
    'GET',
    '/admin/explore-spots',
    (): AdminExploreSpotsResponse => {
      session();
      return {
        season_id: 1,
        min_radius_m: MIN_RADIUS,
        players_now: spots.reduce((n, x) => n + x.players_now, 0),
        spots,
        plant_options: PLANTS.map((p) => ({ ...p, spot_id: spots.find((x) => x.plant.id === p.id)?.id ?? null })),
      };
    },
  ],
  [
    'PATCH',
    '/admin/explore-spots/:id',
    ({ id }, body: AdminExploreSpotPatch) => {
      session();
      const s = spots.find((x) => x.id === Number(id));
      if (!s) throw new ApiError('SPOT_NOT_FOUND', 404);
      if (body.radius_m != null && (body.radius_m < 5 || body.radius_m > 1000)) throw new ApiError('VALIDATION', 400);
      if (body.plant_id != null && body.plant_id !== s.plant.id) {
        const p = PLANTS.find((x) => x.id === body.plant_id);
        if (!p) throw new ApiError('NO_EXPLORER_CARD', 409);
        if (spots.some((x) => x.id !== s.id && x.plant.id === p.id)) throw new ApiError('PLANT_IN_USE', 409);
        s.plant = { id: p.id, name_th: p.name_th, scientific: p.scientific };
        s.card = { template_id: p.template_id, card_no: p.card_no, review_status: 'approved', art: null };
      }
      if (body.active != null) s.active = body.active;
      if (body.lat !== undefined) s.lat = body.lat;
      if (body.lng !== undefined) s.lng = body.lng;
      if (body.radius_m != null) {
        s.radius_m = body.radius_m;
        s.effective_radius_m = Math.max(body.radius_m, MIN_RADIUS);
      }
      return s;
    },
  ],
  [
    'POST',
    '/admin/stations/qr/rotate',
    () => {
      session();
      for (const s of stations) secretGen[s.id] = (secretGen[s.id] ?? 0) + 1;
      return { ok: true, rotated: stations.length };
    },
  ],
  [
    'POST',
    '/admin/stations/:id/qr/rotate',
    ({ id }) => {
      session();
      const s = station(id);
      secretGen[s.id] = (secretGen[s.id] ?? 0) + 1;
      return { ok: true, rotated: 1 };
    },
  ],
  [
    'GET',
    '/admin/stations/qr-print',
    (): QrPrintRow[] => {
      session();
      return stations.map((s) => ({
          station_id: s.id,
          name: s.name,
          qr: `BCQ:S:${s.id}:${sig(s.id)}`,
          active: s.active,
        }));
    },
  ],
];
