import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { closePool, getPool, json, one } from '../src/db';
import { reloadSettings } from '../src/settings';
import {
  checkinToken,
  insertPlay,
  paidSolo,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
  snapshotStations,
  staffAgent,
  type Agent,
} from './helpers';

const app = createApp();
let admin: Agent;

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
  admin = await staffAgent(app, 'test_today_admin', 'admin');
});
beforeEach(() => setBangkokTime('14:00'));
afterEach(resetClock);
afterAll(async () => {
  await resetStaffData();
  await closePool();
});

async function run(opts: {
  status: 'active' | 'completed' | 'expired';
  startUtc: string;
  score: number;
  stations: number[];
}) {
  const p = await paidSolo(app);
  for (const s of opts.stations) await insertPlay({ userId: p.me.id, runId: p.runId, stationId: s });
  await getPool().query(
    `UPDATE runs SET status = ?, started_at = ?, run_score = ?, completed_at = ${opts.status === 'completed' ? 'started_at' : 'NULL'} WHERE id = ?`,
    [opts.status, opts.startUtc, opts.score, p.runId],
  );
  return p;
}

describe('today on GET /admin/dashboard', () => {
  it('counts people, not runs, by outcome and gives the stars of today', async () => {
    await resetPlayerData();
    const done = await run({ status: 'completed', startUtc: '2027-01-15 02:10:00', score: 900, stations: [1, 2, 3] });
    await run({ status: 'active', startUtc: '2027-01-15 02:40:00', score: 300, stations: [1] });
    await run({ status: 'expired', startUtc: '2027-01-15 05:05:00', score: 100, stations: [] });
    await getPool().query(
      `INSERT INTO runs (user_id, order_id, season_id, play_mode, play_date, started_at, completed_at, valid_until, status)
       SELECT user_id, order_id, season_id, play_mode, play_date, started_at, completed_at, valid_until, status
         FROM runs WHERE id = ?`,
      [done.runId],
    );
    await getPool().query('INSERT INTO run_reviews (run_id, user_id, stars) VALUES (?, ?, 4)', [
      done.runId,
      done.me.id,
    ]);

    const d = (await admin.get('/api/admin/dashboard').expect(200)).body;
    expect(d.today).toEqual({ players: 3, playing: 1, completed: 1, reviews: 1, avg_stars: 4 });
  });

  it('a day with no runs gives zeros and nothing to look after', async () => {
    await resetPlayerData();
    const d = (await admin.get('/api/admin/dashboard').expect(200)).body;
    expect(d.today).toEqual({ players: 0, playing: 0, completed: 0, reviews: 0, avg_stars: null });
    expect(d.discounts).toEqual({ baht: 0, count: 0 });
    expect(d.alerts).toEqual({ crowded: [], camera: [], review_plays: 0, reported_names: 0 });
  });
});

describe('discounts on GET /admin/dashboard', () => {
  it('counts bills with a discount today, not rewards or wallpapers that were redeemed', async () => {
    await resetPlayerData();
    const p = await paidSolo(app);
    const redeemed = (kind: 'discount' | 'item', baht: number | null, atUtc: string, status = 'redeemed') =>
      getPool().query(
        `INSERT INTO redemptions (user_id, kind, gp_used, discount_baht, rate_at_redeem, token, expires_at, status, redeemed_at)
         VALUES (?, ?, 100, ?, '{}', ?, ?, ?, ?)`,
        [p.me.id, kind, baht, `test-${kind}-${status}-${atUtc}`.slice(0, 43), atUtc, status, atUtc],
      );
    await redeemed('discount', 50, '2027-01-14 17:00:00');
    await redeemed('discount', 20, '2027-01-15 05:00:00');
    await redeemed('discount', 90, '2027-01-14 16:59:59');
    await redeemed('discount', 70, '2027-01-15 05:00:00', 'cancelled');
    await redeemed('item', null, '2027-01-15 05:00:00');
    const d = (await admin.get('/api/admin/dashboard').expect(200)).body;
    expect(d.discounts).toEqual({ baht: 70, count: 2 });
  });
});

describe('what needs care on GET /admin/dashboard', () => {
  let settingsBefore: unknown;
  let restoreStations: () => Promise<void>;

  beforeAll(async () => {
    settingsBefore = (await one(getPool(), "SELECT setting_value FROM settings WHERE setting_key = 'admin'"))
      ?.setting_value;
    restoreStations = await snapshotStations();
  });
  beforeEach(resetPlayerData);
  afterEach(async () => {
    await setAdminSettings(json<Record<string, number>>(settingsBefore, {}));
    await restoreStations();
  });

  async function setAdminSettings(value: Record<string, number>) {
    await getPool().query("UPDATE settings SET setting_value = ? WHERE setting_key = 'admin'", [JSON.stringify(value)]);
    await reloadSettings();
  }

  it('a station is crowded from the number in the settings on, each person counted at the last station', async () => {
    await setAdminSettings({ ...json<Record<string, number>>(settingsBefore, {}), busy_players: 2 });
    const people = [await paidSolo(app), await paidSolo(app), await paidSolo(app)];
    await checkinToken(people[0].agent, 4);
    await checkinToken(people[1].agent, 4);
    await checkinToken(people[2].agent, 4);
    await checkinToken(people[0].agent, 7);
    const two = (await admin.get('/api/admin/dashboard').expect(200)).body;
    expect(two.busy_players).toBe(2);
    expect(two.alerts.crowded).toEqual([{ station_id: 4, name: expect.any(String), now: 2 }]);
    await checkinToken(people[1].agent, 7);
    const moved = (await admin.get('/api/admin/dashboard').expect(200)).body;
    expect(moved.alerts.crowded.map((c: { station_id: number }) => c.station_id)).toEqual([7]);
  });

  it('camera trouble comes with the share of today, worst first, not for a closed station or one on the fallback game', async () => {
    const p = await paidSolo(app);
    for (const [stationId, fallbacks] of [
      [2, 2],
      [3, 5],
      [8, 5],
      [9, 5],
    ])
      for (let i = 0; i < 5; i++) {
        const id = await insertPlay({ userId: p.me.id, runId: p.runId, stationId });
        if (i < fallbacks) await getPool().query('UPDATE plays SET is_fallback = 1 WHERE id = ?', [id]);
      }
    await getPool().query('UPDATE stations SET force_fallback = 1 WHERE id = 8');
    await getPool().query('UPDATE stations SET active = 0 WHERE id = 9');
    const d = (await admin.get('/api/admin/dashboard').expect(200)).body;
    expect(d.alerts.camera).toEqual([
      { station_id: 3, name: expect.any(String), pct: 100 },
      { station_id: 2, name: expect.any(String), pct: 40 },
    ]);
  });
});

describe('GET /admin/today-players', () => {
  it('lists today newest first with stations and score, paged by run id', async () => {
    await resetPlayerData();
    const a = await run({ status: 'completed', startUtc: '2027-01-15 02:10:00', score: 900, stations: [1, 2, 2, 3] });
    const b = await run({ status: 'active', startUtc: '2027-01-15 03:00:00', score: 300, stations: [4] });
    const c = await run({ status: 'expired', startUtc: '2027-01-15 04:00:00', score: 0, stations: [] });

    const first = (await admin.get('/api/admin/today-players?limit=2').expect(200)).body;
    expect(first.rows.map((r: { run_id: number }) => r.run_id)).toEqual([c.runId, b.runId]);
    expect(first.rows[1]).toMatchObject({
      nickname: b.me.nickname,
      stations: 1,
      score: 300,
      status: 'playing',
      group_name: null,
    });
    expect(first.rows[0].status).toBe('stopped');
    expect(first.next).toBe(b.runId);
    expect(JSON.stringify(first)).not.toMatch(/phone/);

    const second = (await admin.get(`/api/admin/today-players?limit=2&before=${first.next}`).expect(200)).body;
    expect(second.rows).toEqual([
      expect.objectContaining({ run_id: a.runId, stations: 3, score: 900, status: 'completed' }),
    ]);
    expect(second.next).toBeNull();
  });

  it('refuses a page larger than 50 and needs a staff session', async () => {
    await admin.get('/api/admin/today-players?limit=51').expect(400);
    await (await import('supertest')).default(app).get('/api/admin/today-players').expect(401);
  });
});
