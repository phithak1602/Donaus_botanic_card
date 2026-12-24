import type { AdminRanking, AdminStats, AdminStatsStation, GameId, Mode } from '@bcq/shared';
import type { FixtureRoute } from './index';

const STATIONS: [name: string, game: GameId, players: number, now: number, step: number, fallback: number][] = [
  ['พืชกินแมลง', 'pitcher', 24, 0, 7.8, 0],
  ['ไม้ใบ', 'leafseeker', 23, 1, 7.5, 0],
  ['พฤกษศาสตร์พื้นบ้าน', 'cottoncatch', 22, 0, 7.8, 0],
  ['พืชสมุนไพร', 'folkswipe', 21, 1, 7.8, 0],
  ['วงศ์สับปะรด', 'pipes', 20, 0, 8, 0],
  ['บัว', 'lotuspuzzle', 20, 0, 8.1, 0],
  ['พืชทนแล้ง', 'rootmaze', 19, 1, 8.1, 0],
  ['ป่าดิบชื้น', 'rainforest_ar', 18, 0, 8.1, 50],
  ['กล้วยไม้', 'pollinator', 17, 0, 4.2, 0],
  ['พรรณไม้น้ำและผีเสื้อ', 'butterfly_ar', 16, 1, 8.1, 0],
];
const PLAYERS = [2, 2, 2, 2, 3, 4, 9];
const WEEK = PLAYERS.reduce((sum, n) => sum + n, 0);
const DAY_MS = 86_400_000;

const stats = (from: string, to: string): AdminStats => {
  const first = Date.parse(`${from}T00:00:00Z`);
  const n = Math.round((Date.parse(`${to}T00:00:00Z`) - first) / DAY_MS) + 1;
  const days = Array.from({ length: n }, (_, i) => ({
    date: new Date(first + i * DAY_MS).toISOString().slice(0, 10),
    players: PLAYERS[(first / DAY_MS + i) % PLAYERS.length],
  }));
  const share = days.reduce((sum, d) => sum + d.players, 0) / WEEK;
  return {
    from,
    to,
    generated_at: new Date().toISOString(),
    season_start: '2026-12-01',
    played_days: days.map((d) => d.date),
    days,
    hours: [
      { hour: 8, runs: Math.ceil(3 * share) },
      { hour: 9, runs: Math.ceil(9 * share) },
      { hour: 10, runs: Math.ceil(12 * share) },
    ],
    stations: STATIONS.map(([name, game, players, now, avg_step, fallback_pct], i): AdminStatsStation => ({
      id: i + 1,
      name,
      game,
      players: Math.ceil(players * share),
      now,
      avg_step,
      plays: Math.ceil(players * share),
      fallback_pct,
      busy: false,
      camera: fallback_pct >= 20,
    })),
  };
};

const NAMES = ['ใบเตย', 'มะลิ', 'ข้าวหอม', 'ต้นกล้า', 'น้ำผึ้ง'];
const PER_PAGE = 20;
const RANKED = 23;

const ranking = (mode: Mode, season: string | null, page: number): AdminRanking => ({
  mode,
  season: season === 'all' ? null : Number(season ?? 1),
  seasons: [{ id: 1, name_th: 'ฤดูกาล 1' }],
  rows: Array.from({ length: RANKED }, (_, i) => ({
    rank: i + 1,
    user_id: i + 1,
    nickname: i < NAMES.length ? NAMES[i] : `ผู้เล่น ${i + 1}`,
    phone_masked: `08x-xxx-${1000 + i}`,
    score: 26_400 - i * 730,
    play_date: '2026-12-20',
    completed: i % 4 !== 3,
    stations_played: i % 4 !== 3 ? 10 : 4 + (i % 5),
  })).slice((page - 1) * PER_PAGE, page * PER_PAGE),
  total: RANKED,
  held: 1,
  page,
  per_page: PER_PAGE,
  stations_total: 10,
  generated_at: new Date().toISOString(),
});

export const routes: FixtureRoute[] = [
  [
    'GET',
    '/admin/ranking',
    (_p, _b, query) =>
      ranking((query.get('mode') ?? 'medium') as Mode, query.get('season'), Number(query.get('page') ?? 1)),
  ],
  ['GET', '/admin/stats', (_p, _b, query) => stats(query.get('from') ?? '2026-12-15', query.get('to') ?? '2026-12-21')],
];
