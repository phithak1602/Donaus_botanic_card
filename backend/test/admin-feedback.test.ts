import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { closePool, getPool, one } from '../src/db';
import { listJobs } from '../src/jobs';
import { sweepRunReviews } from '../src/jobs/sweep-run-reviews';
import { addMinutes, now } from '../src/lib/time';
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
  await resetStaffData();
  admin = await staffAgent(app, 'test_feedback_admin', 'admin');
});
beforeEach(() => setBangkokTime('14:00'));
afterEach(resetClock);
afterAll(async () => {
  await resetStaffData();
  await closePool();
});

async function reviewed(stars: number, opts: { comment?: string | null; fav?: number | null; playDate?: string } = {}) {
  const p = await paidSolo(app);
  await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 3 });
  await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 8 });
  await getPool().query(
    "UPDATE runs SET status = 'completed', completed_at = CURRENT_TIMESTAMP(3), play_date = ? WHERE id = ?",
    [opts.playDate ?? '2027-01-15', p.runId],
  );
  await getPool().query(
    'INSERT INTO run_reviews (run_id, user_id, stars, fav_station_id, comment) VALUES (?, ?, ?, ?, ?)',
    [p.runId, p.me.id, stars, opts.fav === undefined ? 8 : opts.fav, opts.comment ?? null],
  );
  return p;
}

describe('GET /admin/feedback', () => {
  it('summarises stars, response rate and favourite stations for the range', async () => {
    await resetPlayerData();
    await reviewed(5, { comment: 'สนุกมาก' });
    await reviewed(4);
    await reviewed(1, { comment: 'ร้อนมาก', fav: 3 });
    await reviewed(5, { playDate: '2027-01-10' });
    const quiet = await paidSolo(app);
    await getPool().query("UPDATE runs SET status = 'expired' WHERE id = ?", [quiet.runId]);

    const today = (await admin.get('/api/admin/feedback?days=1').expect(200)).body;
    expect(today).toMatchObject({ from: '2027-01-15', to: '2027-01-15', reviews: 3, finished_runs: 4 });
    expect(today.avg_stars).toBe(3.3);
    expect(today.stars).toEqual([1, 0, 0, 1, 1]);
    expect(today.fav).toEqual([
      { station_id: 8, name: expect.any(String), n: 2 },
      { station_id: 3, name: expect.any(String), n: 1 },
    ]);

    const week = (await admin.get('/api/admin/feedback?days=7').expect(200)).body;
    expect(week).toMatchObject({ from: '2027-01-09', to: '2027-01-15', reviews: 4 });
  });

  it('accepts only 1, 7 or 30 days', async () => {
    await admin.get('/api/admin/feedback?days=5').expect(400);
    await request(app).get('/api/admin/feedback?days=1').expect(401);
  });
});

describe('GET /admin/feedback/comments', () => {
  it('filters to written or low-star reviews and pages newest first', async () => {
    await resetPlayerData();
    const a = await reviewed(5, { comment: 'สนุกมาก' });
    const b = await reviewed(2);
    const c = await reviewed(1, { comment: 'ร้อนมาก' });

    const all = (await admin.get('/api/admin/feedback/comments?days=1&limit=2').expect(200)).body;
    expect(all.counts).toEqual({ all: 3, text: 2, low: 2 });
    expect(all.rows.map((r: { run_id: number }) => r.run_id)).toEqual([c.runId, b.runId]);
    expect(all.rows[0]).toMatchObject({ nickname: c.me.nickname, stars: 1, stations: 2, comment: 'ร้อนมาก' });
    expect(all.next).toBe(b.runId);
    const rest = (await admin.get(`/api/admin/feedback/comments?days=1&limit=2&before=${all.next}`).expect(200)).body;
    expect(rest.rows.map((r: { run_id: number }) => r.run_id)).toEqual([a.runId]);
    expect(rest.next).toBeNull();

    const text = (await admin.get('/api/admin/feedback/comments?days=1&filter=text').expect(200)).body;
    expect(text.rows.map((r: { run_id: number }) => r.run_id)).toEqual([c.runId, a.runId]);
    const low = (await admin.get('/api/admin/feedback/comments?days=1&filter=low').expect(200)).body;
    expect(low.rows.map((r: { run_id: number }) => r.run_id)).toEqual([c.runId, b.runId]);
  });
});

describe('sweepRunReviews', () => {
  it('deletes reviews older than 180 days and keeps newer ones', async () => {
    await resetPlayerData();
    const old = await reviewed(4);
    const fresh = await reviewed(5);
    await getPool().query('UPDATE run_reviews SET created_at = ? WHERE run_id = ?', [
      addMinutes(now(), -181 * 24 * 60),
      old.runId,
    ]);
    await getPool().query('UPDATE run_reviews SET created_at = ? WHERE run_id = ?', [
      addMinutes(now(), -179 * 24 * 60),
      fresh.runId,
    ]);
    expect(await sweepRunReviews(getPool(), now())).toBe(1);
    expect(await one(getPool(), 'SELECT run_id FROM run_reviews WHERE run_id = ?', [old.runId])).toBeNull();
    expect(await one(getPool(), 'SELECT run_id FROM run_reviews WHERE run_id = ?', [fresh.runId])).not.toBeNull();
  });

  it('runs daily as a registered job', () => {
    expect(listJobs().find((j) => j.name === 'sweep-run-reviews')?.cron).toBe('23 3 * * *');
  });
});
