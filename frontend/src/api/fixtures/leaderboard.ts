// Fixture: GET /leaderboard and POST /reports/nickname with the sample boards of design/screens/Leaderboard.dc.html
// (solo ใบไผ่สายฟ้า 9,800 ★★★ … ลูกหว้า 5,870 ★, me #12 5,160 · team ทีมกล้วยไม้ป่า 8,370 …, my team #3 ทีมใบเตย
// 4,330 · school โรงเรียนตัวอย่าง ก 6,140 …, my school not played yet). Every period shows the same sample board.
// Boards are per mode (owner 2026-12-15): every mode shows the same names, scores scaled to that mode's cap.
import type {
  BoardKind,
  BoardPeriod,
  DuelBoardPeriod,
  DuelBoardResponse,
  DuelRankResponse,
  LeaderboardMine,
  LeaderboardResponse,
  Mode,
  ReportNicknameRequest,
} from '@bcq/shared';
import {
  BOARD_KINDS,
  BOARD_PERIODS,
  DEFAULT_BOARD_MODE,
  DUEL_TIERS,
  DUEL_TIER_WINS,
  MODES,
  duelTierOf,
  nextDuelTier,
} from '@bcq/shared';
import type { FixtureRoute } from './index';

const SCALE: Record<Mode, number> = { easy: 0.8, medium: 0.9, hard: 1 };
const scaled = (score: number, mode: Mode) => Math.round((score * SCALE[mode]) / 10) * 10;

const DATA: Record<BoardKind, [name: string, score: number][]> = {
  solo: [
    ['ใบไผ่สายฟ้า', 9800],
    ['ต้นกล้าจอมซ่า', 9300],
    ['มือปราบผึ้ง', 8700],
    ['เด็กชายใบบัว', 7600],
    ['ป้าแสนดี', 7170],
    ['เฟิร์นน้อย', 6770],
    ['ลูกหว้า', 5870],
  ],
  team: [
    ['ทีมกล้วยไม้ป่า', 8370],
    ['ครอบครัวรักต้นไม้', 7330],
    ['ทีมใบเตย', 4330],
    ['แก๊งเรือนกระจก', 4130],
    ['ทีมเฟิร์น', 3670],
    ['ทีมดอกบัว', 3620],
    ['ทีมใบไม้', 3300],
  ],
  school: [
    ['โรงเรียนตัวอย่าง ก', 6140],
    ['โรงเรียนตัวอย่าง ข', 4960],
    ['โรงเรียนตัวอย่าง ค', 4670],
    ['โรงเรียนตัวอย่าง ง', 4100],
    ['โรงเรียนตัวอย่าง จ', 3960],
    ['โรงเรียนตัวอย่าง ฉ', 3480],
    ['โรงเรียนตัวอย่าง ช', 3290],
  ],
};

const MINE: Record<BoardKind, LeaderboardMine> = {
  solo: { rank: 12, name: 'นักสำรวจใบไม้', score: 5160, mode: 'medium', state: 'ranked', date: null },
  team: { rank: 3, name: 'ทีมใบเตย', score: 3900, mode: 'medium', state: 'ranked', date: null },
  school: { rank: null, name: null, score: null, mode: null, state: 'not_played', date: null },
};
const NOT_PLAYED: LeaderboardMine = {
  rank: null,
  name: null,
  score: null,
  mode: null,
  state: 'not_played',
  date: null,
};

function mineOf(kind: BoardKind, mode: Mode): LeaderboardMine {
  const m = MINE[kind];
  if (m.mode !== mode) return NOT_PLAYED;
  const row = DATA[kind].find(([name]) => name === m.name);
  return { ...m, score: row ? scaled(row[1], mode) : m.score };
}

const ID_BASE: Record<BoardKind, number> = { solo: 101, team: 201, school: 301 };

// names reported in this tab leave the sample boards
const reported = new Set<string>();

function bkkToday(): string {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}

function board(kind: BoardKind, period: BoardPeriod, mode: Mode): LeaderboardResponse {
  const mine = mineOf(kind, mode);
  const rows = DATA[kind]
    .map(([name, score], i) => ({ name, score: scaled(score, mode), id: ID_BASE[kind] + i }))
    .filter((r) => !reported.has(`${kind}:${r.id}`))
    .map((r, i) => ({
      rank: i + 1,
      name: r.name,
      score: r.score,
      mode,
      is_me: mine.state === 'ranked' && r.name === mine.name,
      user_id: kind === 'solo' ? r.id : null,
      group_id: kind === 'solo' ? null : r.id,
      date: null,
    }));
  return {
    kind,
    period,
    mode,
    season: period === 'season' ? { id: 1, name: { th: 'ฤดูกาลที่ 1', en: 'Season 1', zh: '第一赛季' } } : null,
    today: bkkToday(),
    rows,
    total: kind === 'solo' ? 48 : rows.length,
    mine,
    updated_at: new Date().toISOString(),
  };
}

const DUELS: [name: string, wins: number, losses: number][] = [
  ['ใบไผ่สายฟ้า', 24, 6],
  ['มือปราบผึ้ง', 19, 8],
  ['เฟิร์นน้อย', 15, 9],
  ['ป้าแสนดี', 11, 4],
  ['นักสำรวจใบไม้', 6, 2],
  ['ลูกหว้า', 6, 7],
  ['เด็กชายใบบัว', 3, 10],
];

function duelRank(): DuelRankResponse {
  const wins = duelBoard('season').mine?.wins ?? 0;
  return {
    season: { id: 1, name: { th: 'ฤดูกาลที่ 1', en: 'Season 1', zh: '第一赛季' } },
    wins,
    tier: duelTierOf(wins, DUEL_TIER_WINS),
    next: nextDuelTier(wins, DUEL_TIER_WINS),
    tiers: DUEL_TIERS.map((tier, i) => ({ tier, wins: DUEL_TIER_WINS[i] })),
    promoted_to: null,
  };
}

function duelBoard(period: DuelBoardPeriod): DuelBoardResponse {
  const rows = DUELS.map(([name, wins, losses], i) => ({ name, wins, losses, user_id: 401 + i }))
    .filter((r) => !reported.has(`solo:${r.user_id}`))
    .map((r, i) => ({
      ...r,
      rank: i + 1,
      tier: duelTierOf(r.wins, DUEL_TIER_WINS),
      is_me: r.name === MINE.solo.name,
    }));
  const me = rows.find((r) => r.is_me);
  return {
    period,
    season: period === 'season' ? { id: 1, name: { th: 'ฤดูกาลที่ 1', en: 'Season 1', zh: '第一赛季' } } : null,
    rows,
    total: rows.length,
    mine: me ? { rank: me.rank, wins: me.wins, losses: me.losses, tier: me.tier, state: 'ranked' } : null,
    updated_at: new Date().toISOString(),
  };
}

export const routes: FixtureRoute[] = [
  ['GET', '/me/duel-rank', () => duelRank()],
  ['GET', '/leaderboard/duel', (_p, _b, query) => duelBoard(query.get('period') === 'all' ? 'all' : 'season')],
  [
    'GET',
    '/leaderboard',
    (_p, _b, query) => {
      const k = (query.get('kind') ?? query.get('type') ?? 'solo') as BoardKind;
      const p = (query.get('period') ?? 'today') as BoardPeriod;
      const m = MODES.find((x) => x === query.get('mode')) ?? DEFAULT_BOARD_MODE;
      return board(BOARD_KINDS.includes(k) ? k : 'solo', BOARD_PERIODS.includes(p) ? p : 'today', m);
    },
  ],
  [
    'POST',
    '/reports/nickname',
    (_p, body: ReportNicknameRequest) => {
      const key =
        body.user_id != null ? `solo:${body.user_id}` : `${body.group_id! >= 301 ? 'school' : 'team'}:${body.group_id}`;
      const already = reported.has(key);
      reported.add(key);
      return { ok: true, already };
    },
  ],
];
