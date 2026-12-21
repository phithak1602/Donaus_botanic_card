// Fixture: auth + session (Main, Login, LoginPick). Sample values from the designs:
// Main "3/10 เล่นต่อ", Login phone 081-234-4521, LoginPick แม่มะลิ / น้องข้าวหอม / น้องข้าวปั้น.
// POST /auth/pin/verify answers "choose" (3 players) by default; PIN 905172 = wrong PIN, PIN 777333 = a temp code
// from staff (set_pin), a phone ending in 0000 = new, a phone ending in 1111 = one player signed in at once (session),
// a phone ending in 3333 = an old account with no PIN. POST /auth/pin/register answers "new", except a phone ending in
// 2222, which already has the 3 players (choose with its PIN, PHONE_TAKEN with another).
import type {
  CurrentRunResponse,
  Me,
  PlayerChoice,
  PlayersResponse,
  TransferResponse,
  VerifyResponse,
} from '@bcq/shared';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

const me: Me = {
  id: 1,
  nickname: 'นักสำรวจใบไม้',
  age_group: 'adult',
  locale: 'th',
  prefs: {},
  phone_masked: '081-xxx-4521',
  gp_balance: 1940,
  has_pin: true,
  rename_notice: false,
};

const players: PlayerChoice[] = [
  { id: 11, nickname: 'แม่มะลิ', age_group: 'adult', run_today: null, cards: 12 },
  { id: 12, nickname: 'น้องข้าวหอม', age_group: 'under15', run_today: { done: 3, total: 10 }, cards: 9 },
  { id: 13, nickname: 'น้องข้าวปั้น', age_group: 'under15', run_today: null, cards: 0 },
];

const run: CurrentRunResponse = {
  run: {
    id: 101,
    mode: 'medium',
    status: 'active',
    play_date: '2026-12-06',
    valid_until: '2026-12-06T10:30:00Z',
    run_score: 0,
    group_id: null,
    stations_done: 3,
    stations_total: 10,
    // MapScreen design: stations 7, 8 and 10 passed, the rest not checked in yet
    stations: Array.from({ length: 10 }, (_, i) => {
      const passed = [7, 8, 10].includes(i + 1);
      return {
        station_id: i + 1,
        state: passed ? ('passed' as const) : ('locked' as const),
        best_step: passed ? 8 : null,
        plays_today: passed ? 1 : 0,
        plays_left: passed ? 2 : 3,
        checkin: null,
      };
    }),
  },
  gp_balance: 1940,
};

export const WRONG_PIN = '905172';
export const TEMP_CODE = '777333';

export const routes: FixtureRoute[] = [
  ['GET', '/me', () => me],
  ['GET', '/me/run/current', () => run],
  [
    'POST',
    '/auth/pin/verify',
    (_p, body: { phone?: string; pin?: string; intent?: string }): VerifyResponse => {
      const phone = String(body?.phone ?? '').replace(/\D/g, '');
      if (body?.pin === WRONG_PIN) throw new ApiError('PIN_INVALID', 400);
      if (body?.pin === TEMP_CODE) return { kind: 'set_pin' };
      if (phone.endsWith('3333')) throw new ApiError('PIN_NOT_SET', 400);
      if (phone.endsWith('0000')) return { kind: 'new', existing: 0 };
      if (phone.endsWith('1111') && body?.intent !== 'register') return { kind: 'session', player: me };
      return { kind: 'choose', players, can_add: true };
    },
  ],
  [
    'POST',
    '/auth/pin/register',
    (_p, body: { phone?: string; pin?: string }): VerifyResponse => {
      const phone = String(body?.phone ?? '').replace(/\D/g, '');
      if (
        body?.pin &&
        /^(\d)\1{5}$|^(012345|123456|234567|345678|456789|987654|876543|765432|654321|543210)$/.test(body.pin)
      ) {
        throw new ApiError('PIN_WEAK', 400);
      }
      if (phone.endsWith('2222')) {
        if (body?.pin === WRONG_PIN) throw new ApiError('PHONE_TAKEN', 409);
        return { kind: 'choose', players, can_add: true };
      }
      return { kind: 'new', existing: 0 };
    },
  ],
  ['POST', '/auth/pin/set', (): VerifyResponse => ({ kind: 'session', player: me })],
  ['POST', '/me/pin', () => null],
  ['POST', '/me/rename-notice/ack', () => ({ ok: true })],
  [
    'POST',
    '/auth/select-player',
    (_p, body: { player_id?: number }) => {
      const p = players.find((x) => x.id === body?.player_id) ?? players[0];
      return { player: { ...me, id: p.id, nickname: p.nickname, age_group: p.age_group } };
    },
  ],
  ['POST', '/auth/logout', () => ({ ok: true })],
  [
    'GET',
    '/auth/players',
    (): PlayersResponse => ({
      players: [
        { id: me.id, nickname: me.nickname, age_group: me.age_group, run_today: { done: 3, total: 10 }, cards: 24 },
        ...players,
      ],
      current: me.id,
    }),
  ],
  [
    'POST',
    '/auth/switch',
    (_p, body: { player_id?: number }) => {
      const p = players.find((x) => x.id === body?.player_id) ?? players[0];
      return { player: { ...me, id: p.id, nickname: p.nickname, age_group: p.age_group } };
    },
  ],
  ['POST', '/auth/transfer', (): TransferResponse => ({ code: 'design-transfer-code', expires_in: 300 })],
  ['POST', '/auth/transfer/redeem', () => ({ player: me })],
];
