// Fixture: explorer spots and explorer plays (ExplorerAlert.dc.html: หญ้าต้น 18 m away, explorer card;
// ExplorerAR.dc.html: the grass tree in the lens). E1 sits 18 m north of the map's sample position
// (MapScreen/mapGeo DESIGN_SAMPLE_POSITION), E2/E3 farther away. POST /explore/:spotId/plays scores the raw result
// with the shared rules (medium run, like the run fixture). Error states can be tried with
// sessionStorage['bcq.fixture.exploreError'] = TOO_FAR | GPS_REQUIRED | REPLAY_LIMIT | SPOT_NOT_FOUND | RUN_EXPIRED.
import { DEFAULT_SETTINGS, scorePlay } from '@bcq/shared';
import type { ExplorePlayRequest, ExplorePlayResponse, ExploreSpot } from '@bcq/shared';
import { DESIGN_SAMPLE_POSITION } from '@/pages/player/MapScreen/mapGeo';
import { ApiError } from '../client';
import { quizOpenForCard } from './cards';
import type { FixtureRoute } from './index';

const M_PER_DEG = 111_320;
const north = (m: number) => DESIGN_SAMPLE_POSITION.lat + m / M_PER_DEG;
const east = (m: number) =>
  DESIGN_SAMPLE_POSITION.lng + m / (M_PER_DEG * Math.cos((DESIGN_SAMPLE_POSITION.lat * Math.PI) / 180));

const base = {
  radius_m: 25,
  found: false,
  card_id: null,
  best_step: null,
  atk: null,
  tier: null,
  plays_today: 0,
  plays_left: 3,
};
export const FIXTURE_SPOTS: ExploreSpot[] = [
  {
    ...base,
    id: 1,
    code: 'E1',
    name: { th: 'หญ้าต้น', en: 'Grass tree', zh: '黄脂木' },
    plant: { id: 3, scientific: 'Xanthorrhoea glauca', art: null },
    template_id: 3,
    lat: north(18),
    lng: DESIGN_SAMPLE_POSITION.lng,
  },
  {
    ...base,
    id: 2,
    code: 'E2',
    name: { th: 'ปรงเขาชะเมา', en: 'Khao Chamao cycad' },
    plant: { id: 20, scientific: 'Cycas chamaoensis', art: null },
    template_id: 20,
    lat: north(-240),
    lng: east(160),
  },
  {
    ...base,
    id: 3,
    code: 'E3',
    name: { th: 'เสม็ดขาว', en: 'Cajeput tree' },
    plant: { id: 19, scientific: 'Melaleuca cajuputi', art: null },
    template_id: 19,
    lat: north(-260),
    lng: east(120),
  },
];

/** card numbers / facts of the explorer cards (cards fixture) */
const CARD: Record<
  number,
  { no: string; element: 'dry' | 'water'; status: string; cites: string | null; fact?: string }
> = {
  1: {
    no: 'E1/03',
    element: 'dry',
    status: 'LC',
    cites: null,
    fact: 'อายุยืนได้หลายร้อยปี ทนไฟป่า ชาวพื้นเมืองออสเตรเลียใช้ก้านช่อดอกทำด้ามหอก',
  },
  2: {
    no: 'E2/03',
    element: 'dry',
    status: 'EN',
    cites: 'II',
    fact: 'ปรงถิ่นเดียวของไทย ขึ้นบนหน้าผาหินแกรนิต อช.เขาชะเมา–เขาวง จ.ระยอง',
  },
  3: { no: 'E3/03', element: 'water', status: 'LC', cites: null },
};

const done = new Map<string, ExplorePlayResponse>();
const best = new Map<number, number>();
let nextId = 501;
let balance = 1940;

/** the outcome of a play whose 3 photos all scored step/10 (= that step) */
const forStep = (step: number) =>
  scorePlay(
    'explorer_lens',
    { rawScore: step * 10, durationMs: 0, extra: { shots: [step / 10, step / 10, step / 10] } },
    'medium',
    'explorer',
    DEFAULT_SETTINGS,
  );

function play(spotId: number, body: ExplorePlayRequest): ExplorePlayResponse {
  const forced = typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('bcq.fixture.exploreError') : null;
  if (forced === 'TOO_FAR')
    throw new ApiError('TOO_FAR', 409, 'Too far from the spot', { distance_m: 64, allowed_m: 40 });
  if (forced) throw new ApiError(forced, forced === 'SPOT_NOT_FOUND' ? 404 : forced === 'GPS_REQUIRED' ? 400 : 409);
  const spot = FIXTURE_SPOTS.find((s) => s.id === spotId);
  if (!spot) throw new ApiError('SPOT_NOT_FOUND', 404);
  if (!body?.client_play_id || body.game_type !== 'explorer_lens') throw new ApiError('VALIDATION', 400);
  const prev = done.get(body.client_play_id);
  if (prev) return prev;
  const o = scorePlay('explorer_lens', body.raw, 'medium', 'explorer', DEFAULT_SETTINGS);
  const before = best.get(spotId) ?? null;
  const upgraded = before == null || o.step > before;
  const held = upgraded ? o : forStep(before!);
  const gp = upgraded ? Math.max(0, o.gpValue - (before == null ? 0 : forStep(before).gpValue)) : 0;
  if (upgraded) best.set(spotId, o.step);
  balance += gp;
  const c = CARD[spotId];
  const res: ExplorePlayResponse = {
    play_id: nextId++,
    station_id: null,
    spot_id: spotId,
    spot_code: spot.code,
    distance_m: body.lat == null || spot.lat == null ? null : 12,
    step: o.step,
    atk: o.atk,
    tier: o.tier,
    card: {
      id: 900 + spotId,
      kind: 'explorer',
      cardName: spot.name.th ?? '',
      sci: spot.plant.scientific,
      status: c.status,
      cites: c.cites,
      fact: c.fact,
      tier: held.tier,
      atk: held.atk,
      step: held.step,
      no: c.no,
      art: spot.plant.art,
      element: c.element,
    },
    upgraded,
    previous_step: before,
    gp_awarded: gp,
    gp_balance: balance,
    plays_left: 2,
    run_completed: false,
    bonuses: [],
    quiz_available: quizOpenForCard(900 + spotId),
    flagged: false,
    flag_reason: null,
    run_just_completed: false,
    card_id: 900 + spotId,
  };
  done.set(body.client_play_id, res);
  return res;
}

export const routes: FixtureRoute[] = [
  ['GET', '/explore/spots', () => FIXTURE_SPOTS],
  ['POST', '/explore/:spotId/plays', (p, body: ExplorePlayRequest) => play(Number(p.spotId), body)],
];
