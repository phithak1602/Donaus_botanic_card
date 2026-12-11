// Fixture: walk (MapScreen, Scanner). Stations = database/seed.sql (names, games, mascots, card plants);
// lat/lng = mapGeo.STATION_GEO (the real positions, as migration 013), and the sample "you are here"
// (mapGeo.DESIGN_SAMPLE_POSITION) is on the walkway from the car park.
// POST /checkins answers like the server: BCQ:S:<id>:… (or a bare 1–10) → station, BCQ:P:<plantId> → sign;
// test codes for the error pages: BAD, CLOSED, REPLAY, EXPIRED, NORUN, TIMEOUT, OFFLINE.
import type { CheckinResponse, GameId, MascotId, StationView } from '@bcq/shared';
import { STATION_GEO } from '@/pages/player/MapScreen/mapGeo';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

type Row = [id: number, th: string, en: string, zh: string, game: GameId, fallback: GameId, mascot: MascotId, plant: [number, string, string, string | null, string]];
const ROWS: Row[] = [
  [1, 'พืชกินแมลง', 'Carnivorous Plants', '食虫植物', 'pitcher', 'fb_quiz', 'pruk', [25, 'เขนงนายพราน (หม้อข้าวหม้อแกงลิง)', 'Tropical pitcher plant', null, 'Nepenthes mirabilis']],
  [2, 'ไม้ใบ', 'Foliage Plants', '观叶植物', 'leafseeker', 'fb_spotdiff', 'pruk', [24, 'หญ้าถอดบ้อง', 'Horsetail', null, 'Equisetum diffusum']],
  [3, 'พฤกษศาสตร์พื้นบ้าน', 'Ethnobotany', '民族植物', 'cottoncatch', 'fb_quiz', 'cattleya', [23, 'ฝ้าย', 'Cotton', '棉花', 'Gossypium herbaceum']],
  [4, 'พืชสมุนไพร', 'Medicinal Plants', '药用植物', 'folkswipe', 'fb_planthome', 'cattleya', [22, 'กระแจะ (ทานาคา)', 'Thanaka', null, 'Naringi crenulata']],
  [5, 'วงศ์สับปะรด', 'Bromeliads', '凤梨科', 'pipes', 'fb_planthome', 'chompu', [26, 'สับปะรดสี', 'Bromeliad', '凤梨', 'Bromeliaceae (species to be chosen)']],
  [6, 'บัว', 'Lotuses & Water Lilies', '莲花', 'lotuspuzzle', 'fb_quiz', 'bua', [21, 'บัวควีนสิริกิติ์', 'Queen Sirikit water lily', '诗丽吉王后睡莲', "Nymphaea 'Queen Sirikit'"]],
  [7, 'พืชทนแล้ง', 'Arid Plants', '耐旱植物', 'rootmaze', 'fb_camwater', 'kulab', [4, 'ถังทอง', 'Golden barrel cactus', '金琥', 'Kroenleinia grusonii']],
  [8, 'ป่าดิบชื้น', 'Tropical Rainforest', '热带雨林', 'rainforest_ar', 'fb_rainforest', 'pruk', [12, 'ปาล์มเจ้าเมืองถลาง', 'Kerriodoxa palm', '白象棕', 'Kerriodoxa elegans']],
  [9, 'กล้วยไม้', 'Orchids', '兰花', 'pollinator', 'fb_orchidmatch', 'cattleya', [13, 'พลูช้าง', 'Siamese vanilla', '暹罗香荚兰', 'Vanilla siamensis']],
  [10, 'พรรณไม้น้ำและผีเสื้อ', 'Aquatic Plant & Butterfly', '水生植物与蝴蝶', 'butterfly_ar', 'fb_frog', 'bua', [16, 'บัวกระด้ง', 'Giant water lily', '亚马逊王莲', 'Victoria amazonica']],
];

const stations: StationView[] = ROWS.map(([id, th, en, zh, game, fallback_game, mascot, [pid, pth, pen, pzh, scientific]]) => {
  const { lat, lng } = STATION_GEO[id];
  return {
    id,
    name: { th, en, zh },
    lat,
    lng,
    active: true,
    closed_reason: null,
    game,
    fallback_game,
    force_fallback: false,
    mascot,
    plant: { id: pid, name: pzh ? { th: pth, en: pen, zh: pzh } : { th: pth, en: pen }, scientific, art: null },
  };
});

const ERRORS: Record<string, () => never> = {
  BAD: () => {
    throw new ApiError('QR_INVALID', 400);
  },
  CLOSED: () => {
    throw new ApiError('STATION_CLOSED', 409, undefined, { nearest_open: 9 });
  },
  REPLAY: () => {
    throw new ApiError('REPLAY_LIMIT', 409, undefined, { plays_today: 3 });
  },
  EXPIRED: () => {
    throw new ApiError('RUN_EXPIRED', 409);
  },
  NORUN: () => {
    throw new ApiError('NO_RUN', 409);
  },
  TIMEOUT: () => {
    throw new ApiError('CHECKIN_EXPIRED', 409);
  },
  OFFLINE: () => {
    throw new ApiError('OFFLINE', 0);
  },
};

function checkin(qr: string): CheckinResponse {
  const code = qr.trim().toUpperCase();
  ERRORS[code]?.();
  const sign = /^BCQ:P:(\d+)/.exec(code);
  if (sign) return { kind: 'sign', plant_id: Number(sign[1]), first_time: true, gp_awarded: 5 };
  const st = /^BCQ:S:(\d+)/.exec(code) ?? /^(\d+)$/.exec(code);
  const id = st ? Number(st[1]) : NaN;
  if (!stations.some((s) => s.id === id)) throw new ApiError('QR_INVALID', 400);
  return {
    kind: 'station',
    station_id: id,
    token: `fixture-${id}`,
    expires_at: new Date(Date.now() + 30 * 60_000).toISOString(),
    plays_left: 3,
    gp_awarded: 20,
  };
}

export const routes: FixtureRoute[] = [
  ['GET', '/stations', () => stations],
  ['POST', '/checkins', (_p, body: { qr?: string }) => checkin(String(body?.qr ?? ''))],
];
