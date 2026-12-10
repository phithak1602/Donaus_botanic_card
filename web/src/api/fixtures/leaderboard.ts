// Fixture: GET /leaderboard and POST /reports/nickname with the sample boards of design/screens/Leaderboard.dc.html
// (solo ใบไผ่สายฟ้า 29,400 ★★★ … ลูกหว้า 17,600 ★, me #12 13,750 · team ทีมกล้วยไม้ป่า 25,120 …, my team #3 ทีมใบเตย
// 12,980 · school โรงเรียนตัวอย่าง ก 18,420 …, my school not played yet). Every period shows the same sample board.
import type { BoardKind, BoardPeriod, LeaderboardMine, LeaderboardResponse, Mode, ReportNicknameRequest } from '@bcq/shared';
import { BOARD_KINDS, BOARD_PERIODS } from '@bcq/shared';
import type { FixtureRoute } from './index';

const MODES: Mode[] = ['easy', 'medium', 'hard'];

const DATA: Record<BoardKind, [name: string, stars: number, score: number][]> = {
  solo: [
    ['ใบไผ่สายฟ้า', 3, 29400],
    ['ต้นกล้าจอมซ่า', 3, 27900],
    ['มือปราบผึ้ง', 3, 26100],
    ['เด็กชายใบบัว', 2, 22800],
    ['ป้าแสนดี', 2, 21500],
    ['เฟิร์นน้อย', 3, 20300],
    ['ลูกหว้า', 1, 17600],
  ],
  team: [
    ['ทีมกล้วยไม้ป่า', 3, 25120],
    ['ครอบครัวรักต้นไม้', 2, 21980],
    ['ทีมใบเตย', 2, 12980],
    ['แก๊งเรือนกระจก', 1, 12400],
    ['ทีมเฟิร์น', 1, 11020],
    ['ทีมดอกบัว', 2, 10870],
    ['ทีมใบไม้', 1, 9900],
  ],
  school: [
    ['โรงเรียนตัวอย่าง ก', 2, 18420],
    ['โรงเรียนตัวอย่าง ข', 1, 14870],
    ['โรงเรียนตัวอย่าง ค', 2, 14010],
    ['โรงเรียนตัวอย่าง ง', 1, 12300],
    ['โรงเรียนตัวอย่าง จ', 2, 11880],
    ['โรงเรียนตัวอย่าง ฉ', 1, 10450],
    ['โรงเรียนตัวอย่าง ช', 1, 9870],
  ],
};

const MINE: Record<BoardKind, LeaderboardMine> = {
  solo: { rank: 12, name: 'นักสำรวจใบไม้', score: 13750, mode: 'medium', state: 'ranked', date: null },
  team: { rank: 3, name: 'ทีมใบเตย', score: 12980, mode: 'medium', state: 'ranked', date: null },
  school: { rank: null, name: null, score: null, mode: null, state: 'not_played', date: null },
};

const ID_BASE: Record<BoardKind, number> = { solo: 101, team: 201, school: 301 };

// names reported in this tab leave the sample boards
const reported = new Set<string>();

function bkkToday(): string {
  return new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
}

function board(kind: BoardKind, period: BoardPeriod): LeaderboardResponse {
  const rows = DATA[kind]
    .map(([name, stars, score], i) => ({ name, mode: MODES[stars - 1], score, id: ID_BASE[kind] + i }))
    .filter((r) => !reported.has(`${kind}:${r.id}`))
    .map((r, i) => ({
      rank: i + 1,
      name: r.name,
      score: r.score,
      mode: r.mode,
      is_me: MINE[kind].state === 'ranked' && r.name === MINE[kind].name,
      user_id: kind === 'solo' ? r.id : null,
      group_id: kind === 'solo' ? null : r.id,
      date: null,
    }));
  return {
    kind,
    period,
    season: period === 'season' ? { id: 1, name: { th: 'ฤดูกาลที่ 1', en: 'Season 1', zh: '第一赛季' } } : null,
    today: bkkToday(),
    rows,
    total: kind === 'solo' ? 48 : rows.length,
    mine: MINE[kind],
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
      return board(BOARD_KINDS.includes(k) ? k : 'solo', BOARD_PERIODS.includes(p) ? p : 'today');
    },
  ],
  [
    'POST',
    '/reports/nickname',
    (_p, body: ReportNicknameRequest) => {
      const key = body.user_id != null ? `solo:${body.user_id}` : `${body.group_id! >= 301 ? 'school' : 'team'}:${body.group_id}`;
      const already = reported.has(key);
      reported.add(key);
      return { ok: true, already };
    },
  ],
];
