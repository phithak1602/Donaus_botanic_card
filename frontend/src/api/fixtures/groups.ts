// Fixture: groups (JoinGroup, GroupHost) with the design's sample values.
//   JoinGroup.dc.html: code 4K7Q2M → ทีมใบเตย, ★★☆ medium, 2/4 seats
//   GroupHost.dc.html: ทีมใบไม้ซ่า, code 481 902, 4/6 seats, average 3,170 on the run score scale, 4 members + 2 empty seats
import type { GroupByCode, GroupView, JoinGroupResponse } from '@bcq/shared';
import { ApiError } from '../client';
import type { FixtureRoute } from './index';

/** garden closing time today (17:00 Asia/Bangkok = 10:00 UTC) */
const closes = () => new Date().toISOString().slice(0, 10) + 'T10:00:00.000Z';

const GROUPS: GroupView[] = [
  {
    id: 1,
    kind: 'team',
    name: 'ทีมใบไม้ซ่า',
    mode: 'medium',
    join_code: '481902',
    seats: 6,
    seats_used: 4,
    expires_at: '',
    average: 3170,
    is_host: true,
    members: [
      { user_id: 11, nickname: 'ฟ้าใส', is_host: true, plays: true, stations_done: 7, run_score: 4950 },
      { user_id: 12, nickname: 'ต้นข้าว', is_host: false, plays: true, stations_done: 6, run_score: 4140 },
      { user_id: 13, nickname: 'มะปราง', is_host: false, plays: true, stations_done: 4, run_score: 2590 },
      { user_id: 14, nickname: 'ภูผา', is_host: false, plays: true, stations_done: 2, run_score: 990 },
    ],
  },
  {
    id: 2,
    kind: 'team',
    name: 'ทีมใบเตย',
    mode: 'medium',
    join_code: '4K7Q2M',
    seats: 4,
    seats_used: 2,
    expires_at: '',
    average: 0,
    is_host: false,
    members: [
      { user_id: 21, nickname: 'ใบบัว', is_host: true, plays: true, stations_done: 0, run_score: 0 },
      { user_id: 22, nickname: 'ข้าวหอม', is_host: false, plays: true, stations_done: 0, run_score: 0 },
    ],
  },
];

const byId = (id: string) => {
  const g = GROUPS.find((x) => String(x.id) === id);
  if (!g) throw new ApiError('GROUP_NOT_FOUND', 404);
  return { ...g, expires_at: closes() };
};

export const routes: FixtureRoute[] = [
  [
    'GET',
    '/groups/by-code/:code',
    ({ code }): GroupByCode => {
      const g = GROUPS.find((x) => x.join_code === code.toUpperCase());
      if (!g) throw new ApiError('GROUP_CODE_INVALID', 404, undefined, { reason: 'not_found' });
      const host = g.members.find((m) => m.is_host);
      return {
        id: g.id,
        kind: g.kind,
        name: g.name,
        mode: g.mode,
        seats: g.seats,
        seats_used: g.seats_used,
        host_nickname: host?.nickname ?? '',
        expires_at: closes(),
      };
    },
  ],
  ['POST', '/groups/:id/join', ({ id }): JoinGroupResponse => (byId(id), { group_id: Number(id), run_id: 101 })],
  ['GET', '/groups/:id', ({ id }): GroupView => byId(id)],
];
