// Fixture: GET /leaderboard and POST /reports/nickname with the sample boards of design/screens/Leaderboard.dc.html
// (solo ใบไผ่สายฟ้า 29,400 ★★★ … ลูกหว้า 17,600 ★, me #12 13,750 · team ทีมกล้วยไม้ป่า 25,120 …, my team #3 ทีมใบเตย
// 12,980 · school โรงเรียนตัวอย่าง ก 18,420 …, my school not played yet). Every period shows the same sample board.
// Boards are per mode (owner 2026-12-15): every mode shows the same names, scores scaled to that mode's cap.
import type {
  BoardKind,
  BoardPeriod,
  LeaderboardMine,
  LeaderboardResponse,
  Mode,
  ReportNicknameRequest,
} from '@bcq/shared';
import { BOARD_KINDS, BOARD_PERIODS, DEFAULT_BOARD_MODE, MODES } from '@bcq/shared';
import type { FixtureRoute } from './index';

const SCALE: Record<Mode, number> = { easy: 0.6, medium: 0.8, hard: 1 };
const scaled = (score: number, mode: Mode) => Math.round((score * SCALE[mode]) / 10) * 10;

const DATA: Record<BoardKind, [name: string, score: number][]> = {
  solo: [
    ['ใบไผ่สายฟ้า', 29400],
    ['ต้นกล้าจอมซ่า', 27900],
    ['มือปราบผึ้ง', 26100],
    ['เด็กชายใบบัว', 22800],
    ['ป้าแสนดี', 21500],
    ['เฟิร์นน้อย', 20300],
    ['ลูกหว้า', 17600],
  ],
  team: [
    ['ทีมกล้วยไม้ป่า', 25120],
    ['ครอบครัวรักต้นไม้', 21980],
    ['ทีมใบเตย', 12980],
    ['แก๊งเรือนกระจก', 12400],
    ['ทีมเฟิร์น', 11020],
    ['ทีมดอกบัว', 10870],
    ['ทีมใบไม้', 9900],
  ],
  school: [
    ['โรงเรียนตัวอย่าง ก', 18420],
    ['โรงเรียนตัวอย่าง ข', 14870],
    ['โรงเรียนตัวอย่าง ค', 14010],
    ['โรงเรียนตัวอย่าง ง', 12300],
    ['โรงเรียนตัวอย่าง จ', 11880],
    ['โรงเรียนตัวอย่าง ฉ', 10450],
    ['โรงเรียนตัวอย่าง ช', 9870],
  ],
};

const MINE: Record<BoardKind, LeaderboardMine> = {
  solo: { rank: 12, name: 'นักสำรวจใบไม้', score: 13750, mode: 'medium', state: 'ranked', date: null },
  team: { rank: 3, name: 'ทีมใบเตย', score: 12980, mode: 'medium', state: 'ranked', date: null },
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

export const routes: FixtureRoute[] = [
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
