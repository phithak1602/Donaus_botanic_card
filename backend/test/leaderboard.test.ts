// Leaderboard (04 §6): GET /leaderboard (9 views, best run per player, ties, group average, exclusions, Bangkok
// "today", cache, my row) and POST /reports/nickname (hide until review, once per reporter per target per day).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { config } from '../src/config';
import { closePool, getPool, one, q } from '../src/db';
import { clearLeaderboardCache } from '../src/modules/leaderboard';
import { TEST_DAY, insertPlay, insertUser, newPhone, resetClock, setBangkokTime, signUp } from './helpers';

const app = createApp();
const db = () => getPool();

/** Like helpers.resetPlayerData, also for per-agent test DBs (botanic_card_quest_test_a …). */
const PLAYER_TABLES = [
  'match_turns', 'matches', 'decks', 'redemptions', 'gp_ledger', 'sign_scans', 'quiz_answers', 'user_cards', 'plays', 'checkins',
  'group_members', 'runs', 'player_groups', 'order_refunds', 'payment_events', 'orders', 'name_reports', 'leaderboard_entries', 'otp_codes', 'users',
];
async function resetPlayerData() {
  if (!/_test(_[a-z0-9]+)?$/.test(config().DB_NAME)) throw new Error('refusing to truncate a non-test database');
  const conn = await db().getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of PLAYER_TABLES) await conn.query(`TRUNCATE TABLE ${t}`);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
}

let seq = 0;
const PREV_DAY = '2027-01-14';
const NEXT_DAY = '2027-01-16';
/** completion instant on TEST_DAY at hh:mm Bangkok */
const at = (hhmm: string, date = TEST_DAY) => new Date(`${date}T${hhmm}:00+07:00`);

async function order(buyer: number, kind: 'solo' | 'team' | 'school' = 'solo', status = 'paid') {
  seq += 1;
  const [r] = await db().query<any>(
    `INSERT INTO orders (order_code, buyer_user_id, kind, age_price, play_mode, seats, price_each, amount, method, status, paid_at)
     VALUES (?, ?, ?, 'adult', 'medium', 1, 120, 120, 'promptpay', ?, UTC_TIMESTAMP(3))`,
    [`LB${Date.now().toString(36)}${seq}`.slice(0, 20), buyer, kind, status],
  );
  return Number(r.insertId);
}

interface RunOpts {
  score: number;
  mode?: 'easy' | 'medium' | 'hard';
  date?: string;
  completedAt?: Date | null;
  status?: 'active' | 'completed' | 'expired' | 'refunded';
  groupId?: number | null;
  seasonId?: number;
}
async function mkRun(userId: number, o: RunOpts) {
  const orderId = await order(userId);
  const [r] = await db().query<any>(
    `INSERT INTO runs (user_id, order_id, group_id, season_id, play_mode, play_date, started_at, completed_at, run_score, valid_until, status)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      userId,
      orderId,
      o.groupId ?? null,
      o.seasonId ?? 1,
      o.mode ?? 'medium',
      o.date ?? TEST_DAY,
      at('09:00', o.date ?? TEST_DAY),
      o.completedAt === undefined ? null : o.completedAt,
      o.score,
      at('16:30', o.date ?? TEST_DAY),
      o.status ?? (o.completedAt ? 'completed' : 'active'),
    ],
  );
  return Number(r.insertId);
}

async function user(nickname: string, age: 'adult' | 'under15' = 'adult') {
  return insertUser(newPhone(), nickname, age);
}

async function mkGroup(kind: 'team' | 'school', name: string, ownerId: number, mode: 'easy' | 'medium' | 'hard' = 'medium') {
  const orderId = await order(ownerId, kind);
  seq += 1;
  const [r] = await db().query<any>(
    `INSERT INTO player_groups (order_id, kind, group_name, owner_user_id, seats, join_code, play_mode, expires_at)
     VALUES (?, ?, ?, ?, 10, ?, ?, ?)`,
    [orderId, kind, name, ownerId, `G${String(seq).padStart(5, '0')}`, mode, at('16:30')],
  );
  return Number(r.insertId);
}

/** Member with a run in the group (plays = false: host/teacher who does not play, no run). */
async function member(groupId: number, userId: number, o: Partial<RunOpts> & { plays?: boolean; host?: boolean } = {}) {
  const plays = o.plays ?? true;
  const runId = plays ? await mkRun(userId, { score: o.score ?? 0, ...o, groupId }) : null;
  await db().query('INSERT INTO group_members (group_id, user_id, run_id, is_host, plays) VALUES (?, ?, ?, ?, ?)', [
    groupId,
    userId,
    runId,
    o.host ? 1 : 0,
    plays ? 1 : 0,
  ]);
  return runId;
}

const flag = (userId: number, runId: number) => insertPlay({ userId, runId, stationId: 1, reviewStatus: 'pending' });

async function board(kind = 'solo', period = 'today', agent?: ReturnType<typeof request.agent>, extra = '') {
  const url = `/api/leaderboard?kind=${kind}&period=${period}${extra}`;
  const r = agent ? await agent.get(url) : await request(app).get(url);
  expect(r.status).toBe(200);
  return r.body;
}
const names = (b: any) => b.rows.map((r: any) => r.name);

beforeAll(async () => {
  await resetPlayerData();
});
beforeEach(async () => {
  await resetPlayerData();
  clearLeaderboardCache();
  setBangkokTime('12:00');
});
afterEach(() => resetClock());
afterAll(async () => {
  await resetPlayerData();
  await db().query('DELETE FROM seasons WHERE id > 1');
  await closePool();
});

describe('GET /leaderboard · solo', () => {
  it('orders by score, one row (the best run) per player, mode badge, public without a session', async () => {
    const a = await user('ใบไผ่สายฟ้า');
    const b = await user('ต้นกล้าจอมซ่า');
    const c = await user('มือปราบผึ้ง');
    await mkRun(a, { score: 29400, mode: 'hard', completedAt: at('11:00') });
    await mkRun(b, { score: 27900, mode: 'hard', completedAt: at('11:00') });
    await mkRun(b, { score: 12000, mode: 'easy', completedAt: at('10:00') });
    await mkRun(c, { score: 26100, mode: 'medium' });
    await mkRun(await user('ยังไม่ได้เล่น'), { score: 0 });

    const r = await board('solo', 'today', undefined, '&mode=hard');
    expect(r).toMatchObject({ kind: 'solo', period: 'today', mode: 'hard', today: TEST_DAY, total: 2, mine: null, season: null });
    expect(r.rows).toEqual([
      { rank: 1, name: 'ใบไผ่สายฟ้า', score: 29400, mode: 'hard', is_me: false, user_id: a, group_id: null, date: null },
      { rank: 2, name: 'ต้นกล้าจอมซ่า', score: 27900, mode: 'hard', is_me: false, user_id: b, group_id: null, date: null },
    ]);
    expect(Date.parse(r.updated_at)).not.toBeNaN();
    expect((await board('solo', 'today', undefined, '&mode=medium')).rows).toEqual([
      { rank: 1, name: 'มือปราบผึ้ง', score: 26100, mode: 'medium', is_me: false, user_id: c, group_id: null, date: null },
    ]);
    expect((await board('solo', 'today', undefined, '&mode=easy')).rows).toEqual([
      { rank: 1, name: 'ต้นกล้าจอมซ่า', score: 12000, mode: 'easy', is_me: false, user_id: b, group_id: null, date: null },
    ]);
    // type= is an alias of kind=
    const alias = await request(app).get('/api/leaderboard?type=solo&period=today&mode=hard').expect(200);
    expect(alias.body.rows).toHaveLength(2);
  });

  it('ties: whoever completed all 10 stations first ranks higher; unfinished after; full ties share the rank', async () => {
    const early = await user('เสร็จก่อน');
    const late = await user('เสร็จหลัง');
    const open1 = await user('ยังไม่จบ1');
    const open2 = await user('ยังไม่จบ2');
    const last = await user('ท้ายสุด');
    await mkRun(late, { score: 20000, completedAt: at('14:00') });
    await mkRun(open1, { score: 20000 });
    await mkRun(early, { score: 20000, completedAt: at('11:30') });
    await mkRun(open2, { score: 20000 });
    await mkRun(last, { score: 100, completedAt: at('09:30') });
    const r = await board();
    expect(r.rows.map((x: any) => [x.rank, x.name])).toEqual([
      [1, 'เสร็จก่อน'],
      [2, 'เสร็จหลัง'],
      [3, expect.stringMatching(/^ยังไม่จบ/)],
      [3, expect.stringMatching(/^ยังไม่จบ/)],
      [5, 'ท้ายสุด'],
    ]);
  });

  it('leaves out flagged runs (next best run shows), reported nicknames, deleted accounts and refunded runs', async () => {
    const flagged = await user('ถูกพัก');
    const fRun = await mkRun(flagged, { score: 25000 });
    await mkRun(flagged, { score: 9000 });
    await flag(flagged, fRun);
    const reported = await user('ชื่อไม่ดี');
    await mkRun(reported, { score: 24000 });
    await db().query("UPDATE users SET nickname_status = 'reported' WHERE id = ?", [reported]);
    const deleted = await user('ลบบัญชีแล้ว');
    await mkRun(deleted, { score: 23000 });
    await db().query('UPDATE users SET deleted_at = UTC_TIMESTAMP(3) WHERE id = ?', [deleted]);
    const refunded = await user('คืนเงิน');
    await mkRun(refunded, { score: 22000, status: 'refunded' });
    const ok = await user('ปกติ');
    await mkRun(ok, { score: 10000 });
    // a confirmed (reviewed) play no longer holds the run
    const reviewed = await user('ตรวจแล้ว');
    const rv = await mkRun(reviewed, { score: 8000 });
    await insertPlay({ userId: reviewed, runId: rv, stationId: 1, reviewStatus: 'confirmed' });

    const r = await board();
    expect(r.rows.map((x: any) => [x.name, x.score])).toEqual([
      ['ปกติ', 10000],
      ['ถูกพัก', 9000],
      ['ตรวจแล้ว', 8000],
    ]);
  });

  it('under-15 players appear by nickname only (no age, phone or other personal field)', async () => {
    const kid = await user('น้องใบบัว', 'under15');
    await mkRun(kid, { score: 15000 });
    const r = await board();
    expect(r.rows[0]).toEqual({ rank: 1, name: 'น้องใบบัว', score: 15000, mode: 'medium', is_me: false, user_id: kid, group_id: null, date: null });
    expect(JSON.stringify(r)).not.toMatch(/phone|age_group|under15/);
  });

  it('today = runs bought on the Bangkok day (midnight Bangkok, not UTC)', async () => {
    const y = await user('เมื่อวาน');
    const t = await user('วันนี้');
    const n = await user('พรุ่งนี้');
    await mkRun(y, { score: 30000, date: PREV_DAY });
    await mkRun(t, { score: 10000, date: TEST_DAY });
    await mkRun(n, { score: 20000, date: NEXT_DAY });

    setBangkokTime('00:00', TEST_DAY); // 17:00 UTC of the previous UTC day
    expect(names(await board())).toEqual(['วันนี้']);
    setBangkokTime('23:59', TEST_DAY); // 16:59 UTC of the same UTC day
    expect(names(await board())).toEqual(['วันนี้']);
    setBangkokTime('00:01', NEXT_DAY); // UTC is still TEST_DAY
    const r = await board();
    expect(r.today).toBe(NEXT_DAY);
    expect(names(r)).toEqual(['พรุ่งนี้']);
  });

  it('season = runs of the current season (or ?season=), all = every run; each keeps the best run per player', async () => {
    const [s2] = await db().query<any>(
      "INSERT INTO seasons (name_th, name_en, starts_at, ends_at, status) VALUES ('ฤดูกาลเก่า', 'Old season', '2026-01-01', '2026-03-31', 'ended')",
    );
    const old = Number(s2.insertId);
    const a = await user('ก');
    const b = await user('ข');
    await mkRun(a, { score: 5000, date: PREV_DAY });
    await mkRun(a, { score: 7000, date: TEST_DAY });
    await mkRun(b, { score: 9000, date: '2026-02-01', seasonId: old });

    const season = await board('solo', 'season');
    expect(season.season).toMatchObject({ id: 1 });
    expect(season.season.name.th).toBeTruthy();
    expect(season.rows.map((x: any) => [x.name, x.score])).toEqual([['ก', 7000]]);
    const past = await board('solo', 'season', undefined, `&season=${old}`);
    expect(past.season).toEqual({ id: old, name: { th: 'ฤดูกาลเก่า', en: 'Old season' } });
    expect(past.rows.map((x: any) => [x.name, x.score])).toEqual([['ข', 9000]]);
    const all = await board('solo', 'all');
    expect(all.rows.map((x: any) => [x.name, x.score])).toEqual([
      ['ข', 9000],
      ['ก', 7000],
    ]);
    await request(app).get('/api/leaderboard?kind=solo&period=season&season=999999').expect(404);
    await request(app).get('/api/leaderboard?kind=duo&period=today').expect(400);
    await request(app).get('/api/leaderboard?kind=solo&period=week').expect(400);
  });

  it('top 50 rows + my row with is_me; my rank equals the RunComplete preview (rank_today)', async () => {
    for (let i = 0; i < 55; i += 1) await mkRun(await user(`ผู้เล่น${i}`), { score: 30000 - i * 100, completedAt: at('10:00') });
    const p = await signUp(app, { nickname: 'ฉันเอง' });
    const runId = await mkRun(p.me.id, { score: 24650, completedAt: at('10:30') });
    const r = await board('solo', 'today', p.agent);
    expect(r.rows).toHaveLength(50);
    expect(r.total).toBe(56);
    // 30000 … 24700 (54 players) are ahead of 24650 → rank 55
    expect(r.mine).toEqual({ rank: 55, name: 'ฉันเอง', score: 24650, mode: 'medium', state: 'ranked', date: null });
    expect(r.rows.some((x: any) => x.is_me)).toBe(false);
    const sum = await p.agent.get(`/api/me/runs/${runId}/summary`).expect(200);
    expect(sum.body.rank_today).toBe(r.mine.rank);

    // a player inside the top 50 sees is_me on the row
    const top = await signUp(app, { nickname: 'ที่หนึ่ง' });
    await mkRun(top.me.id, { score: 31000 });
    clearLeaderboardCache();
    const r2 = await board('solo', 'today', top.agent);
    expect(r2.rows[0]).toMatchObject({ rank: 1, name: 'ที่หนึ่ง', is_me: true });
    expect(r2.mine).toMatchObject({ rank: 1, state: 'ranked' });
  });

  it('my row: not_played without a run in the period, under_review while my run is flagged', async () => {
    const p = await signUp(app, { nickname: 'รอตรวจ' });
    expect((await board('solo', 'today', p.agent)).mine).toEqual({ rank: null, name: null, score: null, mode: null, state: 'not_played', date: null });
    const runId = await mkRun(p.me.id, { score: 18000 });
    await flag(p.me.id, runId);
    clearLeaderboardCache();
    expect((await board('solo', 'today', p.agent)).mine).toEqual({ rank: null, name: 'รอตรวจ', score: 18000, mode: 'medium', state: 'under_review', date: null });
  });

  it('caches a board ~30 s: a new run shows after the cache is cleared', async () => {
    const a = await user('แรก');
    await mkRun(a, { score: 1000 });
    expect(names(await board())).toEqual(['แรก']);
    await mkRun(await user('ทีหลัง'), { score: 2000 });
    const cached = await board();
    expect(names(cached)).toEqual(['แรก']);
    clearLeaderboardCache();
    expect(names(await board())).toEqual(['ทีหลัง', 'แรก']);
  });
});

describe('GET /leaderboard · team / school', () => {
  it('one row per group: average of the members who play (host who does not play left out, unfinished count as is)', async () => {
    const host = await user('หัวหน้า');
    const g = await mkGroup('team', 'ทีมกล้วยไม้ป่า', host, 'hard');
    await member(g, host, { plays: false, host: true });
    await member(g, await user('m1'), { score: 30000, completedAt: at('13:00') });
    await member(g, await user('m2'), { score: 20000, completedAt: at('14:00') });
    await member(g, await user('m3'), { score: 4000 }); // still walking
    const g2 = await mkGroup('team', 'ครอบครัวรักต้นไม้', host);
    await member(g2, await user('n1'), { score: 21980, completedAt: at('12:00') });
    // a school does not show on the team board
    const sc = await mkGroup('school', 'โรงเรียนตัวอย่าง ก', host);
    await member(sc, await user('s1'), { score: 50000 });

    expect((await board('team', 'today', undefined, '&mode=hard')).rows).toEqual([
      { rank: 1, name: 'ทีมกล้วยไม้ป่า', score: 18000, mode: 'hard', is_me: false, user_id: null, group_id: g, date: null },
    ]);
    expect((await board('team', 'today', undefined, '&mode=medium')).rows).toEqual([
      { rank: 1, name: 'ครอบครัวรักต้นไม้', score: 21980, mode: 'medium', is_me: false, user_id: null, group_id: g2, date: null },
    ]);
    // the players also appear on the solo board with their own run
    expect(names(await board('solo'))).toContain('m1');
  });

  it('ties between groups: the group whose last member finished first ranks higher', async () => {
    const o = await user('o');
    const a = await mkGroup('team', 'ทีมช้า', o);
    await member(a, await user('a1'), { score: 10000, completedAt: at('15:00') });
    await member(a, await user('a2'), { score: 10000, completedAt: at('11:00') });
    const b = await mkGroup('team', 'ทีมเร็ว', o);
    await member(b, await user('b1'), { score: 10000, completedAt: at('13:00') });
    await member(b, await user('b2'), { score: 10000, completedAt: at('12:00') });
    const c = await mkGroup('team', 'ทีมยังไม่ครบ', o);
    await member(c, await user('c1'), { score: 10000, completedAt: at('09:00') });
    await member(c, await user('c2'), { score: 10000 });
    expect(names(await board('team'))).toEqual(['ทีมเร็ว', 'ทีมช้า', 'ทีมยังไม่ครบ']);
  });

  it('exclusions: reported group name, a flagged member run (row held), refunded / deleted members leave the average', async () => {
    const o = await user('o');
    const rep = await mkGroup('team', 'ชื่อทีมไม่ดี', o);
    await member(rep, await user('r1'), { score: 9000 });
    await db().query("UPDATE player_groups SET name_status = 'reported' WHERE id = ?", [rep]);
    const fl = await mkGroup('team', 'ทีมถูกพัก', o);
    const f1 = await user('f1');
    const fRun = await member(fl, f1, { score: 9000 });
    await flag(f1, fRun!);
    const mix = await mkGroup('team', 'ทีมผสม', o);
    await member(mix, await user('x1'), { score: 8000 });
    await member(mix, await user('x2'), { score: 2000, status: 'refunded' });
    const gone = await user('x3');
    await member(mix, gone, { score: 1000 });
    await db().query('UPDATE users SET deleted_at = UTC_TIMESTAMP(3) WHERE id = ?', [gone]);
    const r = await board('team');
    expect(r.rows.map((x: any) => [x.name, x.score])).toEqual([['ทีมผสม', 8000]]);
  });

  it('a school that came more than once shows its name with the date; my group is marked', async () => {
    const teacher = await signUp(app, { nickname: 'ครูสมศรี' });
    const a = await mkGroup('school', 'โรงเรียนตัวอย่าง ข', teacher.me.id);
    await member(a, teacher.me.id, { plays: false, host: true });
    await member(a, await user('k1'), { score: 14870, date: PREV_DAY });
    const b = await mkGroup('school', 'โรงเรียนตัวอย่าง ข', teacher.me.id);
    await member(b, await user('k2'), { score: 12000, date: TEST_DAY });
    const c = await mkGroup('school', 'โรงเรียนตัวอย่าง ค', teacher.me.id);
    await member(c, await user('k3'), { score: 11000, date: TEST_DAY });

    const r = await board('school', 'season', teacher.agent);
    expect(r.rows.map((x: any) => [x.name, x.date, x.is_me])).toEqual([
      ['โรงเรียนตัวอย่าง ข', PREV_DAY, true],
      ['โรงเรียนตัวอย่าง ข', TEST_DAY, false],
      ['โรงเรียนตัวอย่าง ค', null, false],
    ]);
    expect(r.mine).toEqual({ rank: 1, name: 'โรงเรียนตัวอย่าง ข', score: 14870, mode: 'medium', state: 'ranked', date: PREV_DAY });
    // today: only the groups that played today
    const today = await board('school', 'today', teacher.agent);
    expect(today.rows.map((x: any) => [x.name, x.date])).toEqual([
      ['โรงเรียนตัวอย่าง ข', null],
      ['โรงเรียนตัวอย่าง ค', null],
    ]);
    // the teacher is not in group b → the team board / school today rows are not "me"; mine = not played today
    expect(today.mine.state).toBe('not_played');
  });
});

describe('GET /leaderboard · one board per mode (owner 2026-12-15)', () => {
  it('mode defaults to medium when left out; a bad or repeated mode is a 400', async () => {
    await mkRun(await user('กลาง'), { score: 20000, mode: 'medium' });
    await mkRun(await user('ยาก'), { score: 29000, mode: 'hard' });
    const r = await board();
    expect(r.mode).toBe('medium');
    expect(names(r)).toEqual(['กลาง']);
    for (const bad of ['expert', 'EASY', '', '1']) {
      const res = await request(app).get(`/api/leaderboard?kind=solo&period=today&mode=${bad}`).expect(400);
      expect(res.body.error.code).toBe('VALIDATION');
    }
    await request(app).get('/api/leaderboard?kind=solo&period=today&mode=easy&mode=hard').expect(400);
  });

  it('a player only competes with runs of the same mode on every period', async () => {
    const e = await user('ง่ายเก่ง');
    const h = await user('ยากธรรมดา');
    await mkRun(e, { score: 18000, mode: 'easy', completedAt: at('10:00') });
    await mkRun(h, { score: 15000, mode: 'hard', completedAt: at('10:00') });
    for (const period of ['today', 'season', 'all']) {
      clearLeaderboardCache();
      const easy = await board('solo', period, undefined, '&mode=easy');
      const hard = await board('solo', period, undefined, '&mode=hard');
      expect(easy.rows.map((x: any) => [x.rank, x.name, x.mode])).toEqual([[1, 'ง่ายเก่ง', 'easy']]);
      expect(hard.rows.map((x: any) => [x.rank, x.name, x.mode])).toEqual([[1, 'ยากธรรมดา', 'hard']]);
      expect((await board('solo', period, undefined, '&mode=medium')).rows).toEqual([]);
    }
  });

  it('my row is per mode: ranked on the mode I played, not_played on the others', async () => {
    const p = await signUp(app, { nickname: 'สองระดับ' });
    await mkRun(p.me.id, { score: 9000, mode: 'easy', completedAt: at('10:00') });
    await mkRun(p.me.id, { score: 21000, mode: 'hard', completedAt: at('11:00') });
    await mkRun(await user('คู่แข่งง่าย'), { score: 12000, mode: 'easy', completedAt: at('10:00') });
    const easy = await board('solo', 'today', p.agent, '&mode=easy');
    expect(easy.mine).toEqual({ rank: 2, name: 'สองระดับ', score: 9000, mode: 'easy', state: 'ranked', date: null });
    const hard = await board('solo', 'today', p.agent, '&mode=hard');
    expect(hard.mine).toEqual({ rank: 1, name: 'สองระดับ', score: 21000, mode: 'hard', state: 'ranked', date: null });
    const medium = await board('solo', 'today', p.agent, '&mode=medium');
    expect(medium.mine).toEqual({ rank: null, name: null, score: null, mode: null, state: 'not_played', date: null });
  });

  it('team / school boards use the group play_mode', async () => {
    const o = await user('o');
    const easyTeam = await mkGroup('team', 'ทีมง่าย', o, 'easy');
    await member(easyTeam, await user('e1'), { score: 15000, mode: 'easy' });
    const hardTeam = await mkGroup('team', 'ทีมยาก', o, 'hard');
    await member(hardTeam, await user('h1'), { score: 25000, mode: 'hard' });
    const hardSchool = await mkGroup('school', 'โรงเรียนยาก', o, 'hard');
    await member(hardSchool, await user('s1'), { score: 20000, mode: 'hard' });
    expect(names(await board('team', 'today', undefined, '&mode=easy'))).toEqual(['ทีมง่าย']);
    expect(names(await board('team', 'today', undefined, '&mode=hard'))).toEqual(['ทีมยาก']);
    expect(names(await board('team', 'today', undefined, '&mode=medium'))).toEqual([]);
    expect(names(await board('school', 'today', undefined, '&mode=hard'))).toEqual(['โรงเรียนยาก']);
    expect(names(await board('school', 'today', undefined, '&mode=easy'))).toEqual([]);
  });

  it('the cache keeps one board per mode: a cached easy board is never served for hard', async () => {
    await mkRun(await user('ง่าย1'), { score: 10000, mode: 'easy' });
    await mkRun(await user('ยาก1'), { score: 20000, mode: 'hard' });
    expect(names(await board('solo', 'today', undefined, '&mode=easy'))).toEqual(['ง่าย1']);
    expect(names(await board('solo', 'today', undefined, '&mode=hard'))).toEqual(['ยาก1']);
    await mkRun(await user('ง่าย2'), { score: 11000, mode: 'easy' });
    expect(names(await board('solo', 'today', undefined, '&mode=easy'))).toEqual(['ง่าย1']);
    clearLeaderboardCache();
    expect(names(await board('solo', 'today', undefined, '&mode=easy'))).toEqual(['ง่าย2', 'ง่าย1']);
  });

  it('RunComplete rank_today ranks only against runs of the same mode bought the same day', async () => {
    const p = await signUp(app, { nickname: 'ผู้เล่นง่าย' });
    const runId = await mkRun(p.me.id, { score: 15000, mode: 'easy', completedAt: at('10:00') });
    await mkRun(await user('ยากสูงกว่า1'), { score: 29000, mode: 'hard', completedAt: at('09:00') });
    await mkRun(await user('ยากสูงกว่า2'), { score: 28000, mode: 'hard', completedAt: at('09:00') });
    await mkRun(await user('กลางสูงกว่า'), { score: 23000, mode: 'medium', completedAt: at('09:00') });
    await mkRun(await user('ง่ายสูงกว่า'), { score: 17000, mode: 'easy', completedAt: at('09:00') });
    await mkRun(await user('ง่ายต่ำกว่า'), { score: 8000, mode: 'easy', completedAt: at('09:00') });
    const sum = (await p.agent.get(`/api/me/runs/${runId}/summary`).expect(200)).body;
    expect(sum.rank_today).toBe(2);
    expect((await board('solo', 'today', p.agent, '&mode=easy')).mine.rank).toBe(sum.rank_today);
  });
});

describe('POST /reports/nickname', () => {
  it('hides the nickname at once, stores a pending report, once per reporter per target per Bangkok day', async () => {
    const bad = await user('ชื่อหยาบ');
    await mkRun(bad, { score: 20000 });
    await mkRun(await user('ดี'), { score: 10000 });
    const p = await signUp(app, { nickname: 'ผู้รายงาน' });
    expect(names(await board())).toEqual(['ชื่อหยาบ', 'ดี']);

    const r = await p.agent.post('/api/reports/nickname').send({ user_id: bad, reason: 'คำหยาบ' }).expect(200);
    expect(r.body).toEqual({ ok: true, already: false });
    expect(names(await board())).toEqual(['ดี']); // cache cleared by the report
    const row = await one<any>(db(), 'SELECT reported_user, reported_group, reported_by, reason, status FROM name_reports');
    expect(row).toMatchObject({ reported_user: bad, reported_group: null, reported_by: p.me.id, reason: 'คำหยาบ', status: 'pending' });
    expect((await one<any>(db(), 'SELECT nickname_status FROM users WHERE id = ?', [bad])).nickname_status).toBe('reported');

    // same day again: nothing new
    expect((await p.agent.post('/api/reports/nickname').send({ user_id: bad }).expect(200)).body).toEqual({ ok: true, already: true });
    setBangkokTime('23:59');
    expect((await p.agent.post('/api/reports/nickname').send({ user_id: bad }).expect(200)).body.already).toBe(true);
    // next Bangkok day (UTC still the same day): a new report is allowed
    setBangkokTime('00:05', NEXT_DAY);
    expect((await p.agent.post('/api/reports/nickname').send({ user_id: bad }).expect(200)).body.already).toBe(false);
    expect((await q(db(), 'SELECT id FROM name_reports')).length).toBe(2);

    // another reporter may report the same name the same day
    const p2 = await signUp(app, { nickname: 'อีกคน' });
    expect((await p2.agent.post('/api/reports/nickname').send({ user_id: bad }).expect(200)).body.already).toBe(false);
  });

  it('reports a team / school name: hidden from the group board until review', async () => {
    const o = await user('o');
    const g = await mkGroup('team', 'ทีมชื่อแปลก', o);
    await member(g, await user('t1'), { score: 9000 });
    const p = await signUp(app);
    expect(names(await board('team'))).toEqual(['ทีมชื่อแปลก']);
    await p.agent.post('/api/reports/nickname').send({ group_id: g }).expect(200);
    expect(names(await board('team'))).toEqual([]);
    expect(await one<any>(db(), 'SELECT reported_user, reported_group, status FROM name_reports')).toEqual({ reported_user: null, reported_group: g, status: 'pending' });
    expect((await one<any>(db(), 'SELECT name_status FROM player_groups WHERE id = ?', [g])).name_status).toBe('reported');
  });

  it('rejects: no session, both/neither target, own name or own group, unknown or deleted target', async () => {
    const other = await user('คนอื่น');
    await request(app).post('/api/reports/nickname').send({ user_id: other }).expect(401);
    const p = await signUp(app, { nickname: 'ตัวเอง' });
    expect((await p.agent.post('/api/reports/nickname').send({}).expect(400)).body.error.code).toBe('VALIDATION');
    await p.agent.post('/api/reports/nickname').send({ user_id: other, group_id: 1 }).expect(400);
    await p.agent.post('/api/reports/nickname').send({ user_id: other, reason: 'x'.repeat(161) }).expect(400);
    expect((await p.agent.post('/api/reports/nickname').send({ user_id: p.me.id }).expect(400)).body.error.code).toBe('REPORT_SELF');
    const g = await mkGroup('team', 'ทีมฉัน', other);
    await member(g, p.me.id, { score: 100 });
    expect((await p.agent.post('/api/reports/nickname').send({ group_id: g }).expect(400)).body.error.code).toBe('REPORT_SELF');
    expect((await p.agent.post('/api/reports/nickname').send({ user_id: 99999999 }).expect(404)).body.error.code).toBe('REPORT_TARGET_NOT_FOUND');
    await p.agent.post('/api/reports/nickname').send({ group_id: 99999999 }).expect(404);
    await db().query('UPDATE users SET deleted_at = UTC_TIMESTAMP(3) WHERE id = ?', [other]);
    await p.agent.post('/api/reports/nickname').send({ user_id: other }).expect(404);
    expect((await q(db(), 'SELECT id FROM name_reports')).length).toBe(0);
  });
});
