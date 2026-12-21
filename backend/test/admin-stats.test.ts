import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { AdminStats, AdminStatsStation } from '@bcq/shared';
import { zonedTimeToUtc } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, getPool } from '../src/db';
import { now } from '../src/lib/time';
import { liveByStation } from '../src/modules/admin/live';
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
  TEST_DAY,
  type Agent,
} from './helpers';

const app = createApp();
let staff: Agent;
let restoreStations: () => Promise<void>;

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
  restoreStations = await snapshotStations();
  staff = await staffAgent(app, 'test_stats_staff', 'staff');
});
beforeEach(async () => {
  setBangkokTime('14:00');
  await resetPlayerData();
});
afterEach(async () => {
  resetClock();
  await restoreStations();
});
afterAll(async () => {
  await resetPlayerData();
  await resetStaffData();
  await closePool();
});

async function runOn(day: string, time: string, status = 'completed') {
  const p = await paidSolo(app);
  await getPool().query('UPDATE runs SET play_date = ?, started_at = ?, status = ? WHERE id = ?', [
    day,
    zonedTimeToUtc(day, time, 'Asia/Bangkok'),
    status,
    p.runId,
  ]);
  return p;
}

const stats = async (query = ''): Promise<AdminStats> => (await staff.get(`/api/admin/stats${query}`).expect(200)).body;
const station = (d: AdminStats, id: number): AdminStatsStation => {
  const row = d.stations.find((s) => s.id === id);
  if (!row) throw new Error(`station ${id} is missing`);
  return row;
};
const fallback = (playId: number) => getPool().query('UPDATE plays SET is_fallback = 1 WHERE id = ?', [playId]);

describe('GET /admin/stats', () => {
  it('needs a staff session and gives the last 7 days when no date is asked for', async () => {
    await request(app).get('/api/admin/stats').expect(401);
    const d = await stats();
    expect([d.from, d.to]).toEqual(['2027-01-09', TEST_DAY]);
    expect(d.days.map((x) => x.date)).toEqual([
      '2027-01-09',
      '2027-01-10',
      '2027-01-11',
      '2027-01-12',
      '2027-01-13',
      '2027-01-14',
      '2027-01-15',
    ]);
    expect(d.season_start).toBe('2026-12-01');
  });

  it('refuses half a range, a range that ends before it starts and one longer than 400 days', async () => {
    const code = async (query: string) => (await staff.get(`/api/admin/stats${query}`).expect(400)).body.error.code;
    expect(await code('?from=2027-01-10')).toBe('RANGE_INVALID');
    expect(await code('?from=2027-01-10&to=2027-01-09')).toBe('RANGE_INVALID');
    expect(await code('?from=2025-01-01&to=2027-01-15')).toBe('RANGE_TOO_LONG');
  });

  it('an empty range gives a zero for every day, no hours and ten stations without players', async () => {
    const d = await stats('?from=2027-01-01&to=2027-01-02');
    expect(d.days).toEqual([
      { date: '2027-01-01', players: 0 },
      { date: '2027-01-02', players: 0 },
    ]);
    expect(d.hours).toEqual([]);
    expect(d.played_days).toEqual([]);
    expect(d.stations.map((s) => s.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(d.stations[0]).toMatchObject({ players: 0, plays: 0, now: 0, avg_step: null, fallback_pct: 0 });
    expect(d.stations.some((s) => s.busy || s.camera)).toBe(false);
  });

  it('cuts days and hours at Bangkok midnight, both ends of the range included', async () => {
    await runOn('2027-01-11', '23:59');
    await runOn('2027-01-12', '00:01');
    await runOn('2027-01-13', '23:59');
    await runOn('2027-01-14', '00:01');
    const d = await stats('?from=2027-01-12&to=2027-01-13');
    expect(d.days).toEqual([
      { date: '2027-01-12', players: 1 },
      { date: '2027-01-13', players: 1 },
    ]);
    expect(d.hours).toEqual([
      { hour: 0, runs: 1 },
      { hour: 23, runs: 1 },
    ]);
    expect(d.played_days).toEqual(['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14']);
  });

  it('counts a person once a day, every start in the hours, and leaves refunded runs out', async () => {
    const p = await runOn(TEST_DAY, '09:10');
    await runOn(TEST_DAY, '09:40', 'refunded');
    await getPool().query(
      `INSERT INTO runs (user_id, order_id, season_id, play_mode, play_date, started_at, valid_until)
       SELECT user_id, order_id, season_id, play_mode, play_date, ?, valid_until FROM runs WHERE id = ?`,
      [zonedTimeToUtc(TEST_DAY, '13:20', 'Asia/Bangkok'), p.runId],
    );
    const d = await stats(`?from=${TEST_DAY}&to=${TEST_DAY}`);
    expect(d.days).toEqual([{ date: TEST_DAY, players: 1 }]);
    expect(d.hours).toEqual([
      { hour: 9, runs: 1 },
      { hour: 13, runs: 1 },
    ]);
  });

  it('gives players, average step and fallback share of each station in the range only', async () => {
    const a = await runOn(TEST_DAY, '09:00');
    const b = await runOn(TEST_DAY, '09:30');
    const play = (p: { me: { id: number }; runId: number }, stationId: number, step: number, playDate = TEST_DAY) =>
      insertPlay({ userId: p.me.id, runId: p.runId, stationId, step, playDate });
    await play(a, 8, 9);
    await play(a, 8, 8);
    await fallback(await play(b, 8, 4));
    await play(b, 8, 1, '2027-01-08');
    const voided = await play(b, 9, 10);
    await play(b, 9, 4);
    await getPool().query("UPDATE plays SET review_status = 'voided' WHERE id = ?", [voided]);
    const d = await stats(`?from=${TEST_DAY}&to=${TEST_DAY}`);
    expect(station(d, 8)).toMatchObject({ players: 2, plays: 3, avg_step: 7, fallback_pct: 33, camera: false });
    expect(station(d, 9)).toMatchObject({ players: 1, plays: 2, avg_step: 4, fallback_pct: 0 });
    expect(JSON.stringify(d)).not.toMatch(/phone|nickname/);
  });

  it('marks a camera problem from the share and the number of plays in the settings, not where staff chose the fallback', async () => {
    const p = await runOn(TEST_DAY, '09:00');
    for (const id of [3, 8, 10])
      for (let i = 0; i < (id === 3 ? 4 : 5); i++)
        await fallback(await insertPlay({ userId: p.me.id, runId: p.runId, stationId: id }));
    await getPool().query('UPDATE stations SET force_fallback = 1 WHERE id = 10');
    const d = await stats();
    expect(station(d, 3)).toMatchObject({ fallback_pct: 100, camera: false });
    expect(station(d, 8)).toMatchObject({ fallback_pct: 100, camera: true });
    expect(station(d, 10)).toMatchObject({ fallback_pct: 100, camera: false });
  });

  it('a person with live check-ins at three stations is there now once, at the last one, whatever the range', async () => {
    const p = await paidSolo(app);
    for (const id of [2, 5, 9]) await checkinToken(p.agent, id);
    expect(await liveByStation(getPool(), now())).toEqual(new Map([[9, 1]]));
    const d = await stats('?from=2026-12-05&to=2026-12-06');
    expect(d.stations.filter((s) => s.now > 0).map((s) => [s.id, s.now])).toEqual([[9, 1]]);
  });
});
