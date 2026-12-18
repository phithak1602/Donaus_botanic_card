import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { closePool, getPool } from '../src/db';
import {
  insertPlay,
  paidSolo,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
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
  it('counts runs by outcome, sums run scores and buckets starts by Bangkok hour', async () => {
    await resetPlayerData();
    const done = await run({ status: 'completed', startUtc: '2027-01-15 02:10:00', score: 900, stations: [1, 2, 3] });
    await run({ status: 'active', startUtc: '2027-01-15 02:40:00', score: 300, stations: [1] });
    await run({ status: 'expired', startUtc: '2027-01-15 05:05:00', score: 100, stations: [] });
    await getPool().query('INSERT INTO run_reviews (run_id, user_id, stars) VALUES (?, ?, 4)', [
      done.runId,
      done.me.id,
    ]);

    const d = (await admin.get('/api/admin/dashboard').expect(200)).body;
    expect(d.today).toEqual({
      started: 3,
      playing: 1,
      completed: 1,
      stopped: 1,
      score_total: 1300,
      reviews: 1,
      avg_stars: 4,
    });
    expect(d.hourly).toEqual([
      { hour: 9, n: 2 },
      { hour: 12, n: 1 },
    ]);
  });

  it('a day with no runs gives zeros and no hours', async () => {
    await resetPlayerData();
    const d = (await admin.get('/api/admin/dashboard').expect(200)).body;
    expect(d.today).toEqual({
      started: 0,
      playing: 0,
      completed: 0,
      stopped: 0,
      score_total: 0,
      reviews: 0,
      avg_stars: null,
    });
    expect(d.hourly).toEqual([]);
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
