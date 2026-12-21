import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { AdminFeedbackComments } from '@bcq/shared';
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

async function gameOf(stationId: number): Promise<string> {
  const r = await one<{ game_type: string }>(getPool(), 'SELECT game_type FROM stations WHERE id = ?', [stationId]);
  return r?.game_type ?? '';
}

async function reviewedAt(runId: number, minutesAgo: number) {
  await getPool().query('UPDATE run_reviews SET created_at = ? WHERE run_id = ?', [
    addMinutes(now(), -minutesAgo),
    runId,
  ]);
}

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
  it('summarises stars, response rate and favourite games for the range', async () => {
    await resetPlayerData();
    await reviewed(5, { comment: 'สนุกมาก' });
    await reviewed(4);
    await reviewed(1, { comment: 'ร้อนมาก', fav: 3 });
    await reviewed(5, { playDate: '2027-01-10' });
    const quiet = await paidSolo(app);
    await getPool().query("UPDATE runs SET status = 'expired' WHERE id = ?", [quiet.runId]);

    const today = (await admin.get('/api/admin/feedback?from=2027-01-15&to=2027-01-15').expect(200)).body;
    expect(today).toMatchObject({ from: '2027-01-15', to: '2027-01-15', reviews: 3, finished_runs: 4 });
    expect(today.avg_stars).toBe(3.3);
    expect(today.stars).toEqual([1, 0, 0, 1, 1]);
    expect(today.fav).toEqual([
      { station_id: 8, game: await gameOf(8), n: 2 },
      { station_id: 3, game: await gameOf(3), n: 1 },
    ]);

    const week = (await admin.get('/api/admin/feedback').expect(200)).body;
    expect(week).toMatchObject({ from: '2027-01-09', to: '2027-01-15', reviews: 4, season_start: '2026-12-01' });
    const older = (await admin.get('/api/admin/feedback?from=2027-01-10&to=2027-01-14').expect(200)).body;
    expect(older).toMatchObject({ reviews: 1, finished_runs: 1, avg_stars: 5 });
  });

  it('answers with zeros for days nobody played', async () => {
    const r = (await admin.get('/api/admin/feedback?from=2026-02-01&to=2026-02-03').expect(200)).body;
    expect(r).toMatchObject({ reviews: 0, finished_runs: 0, avg_stars: null, stars: [0, 0, 0, 0, 0], fav: [] });
  });

  it('refuses a wrong or endless range and people who are not signed in', async () => {
    await admin.get('/api/admin/feedback?from=2027-01-15&to=2027-01-01').expect(400);
    await admin.get('/api/admin/feedback?from=2020-01-01&to=2027-01-15').expect(400);
    await admin.get('/api/admin/feedback/comments?from=2027-13-01&to=2027-13-02').expect(400);
    await request(app).get('/api/admin/feedback').expect(401);
  });
});

const DAY = 'from=2027-01-15&to=2027-01-15';

async function comments(query = ''): Promise<AdminFeedbackComments> {
  return (await admin.get(`/api/admin/feedback/comments?${DAY}${query}`).expect(200)).body;
}
const runsOf = (r: AdminFeedbackComments) => r.rows.map((x) => x.run_id);

describe('GET /admin/feedback/comments', () => {
  it('filters to one star count or to written reviews, newest first', async () => {
    await resetPlayerData();
    const a = await reviewed(5, { comment: 'สนุกมาก' });
    const b = await reviewed(2);
    const c = await reviewed(1, { comment: 'ร้อนมาก' });
    const yesterday = await reviewed(1, { playDate: '2027-01-14' });
    await reviewedAt(yesterday.runId, 40);
    await reviewedAt(a.runId, 30);
    await reviewedAt(b.runId, 20);
    await reviewedAt(c.runId, 10);

    const all = await comments();
    expect(runsOf(all)).toEqual([c.runId, b.runId, a.runId]);
    expect(all).toMatchObject({ total: 3, page: 1 });
    expect(all.rows[0]).toEqual({
      run_id: c.runId,
      nickname: c.me.nickname,
      stars: 1,
      fav_game: await gameOf(8),
      comment: 'ร้อนมาก',
      created_at: expect.any(String),
    });
    expect(runsOf(await comments('&text=1'))).toEqual([c.runId, a.runId]);
    expect(runsOf(await comments('&stars=2'))).toEqual([b.runId]);
    expect(runsOf(await comments('&stars=5&text=1'))).toEqual([a.runId]);
    expect(await comments('&stars=4')).toMatchObject({ rows: [], total: 0, page: 1 });
  });

  it('sorts the lowest stars first and keeps the order over the pages', async () => {
    await resetPlayerData();
    const good = await reviewed(5);
    const bad = await reviewed(1);
    const middle = await reviewed(3);
    const badToo = await reviewed(1);
    await reviewedAt(good.runId, 5);
    await reviewedAt(bad.runId, 40);
    await reviewedAt(middle.runId, 10);
    await reviewedAt(badToo.runId, 30);

    const first = await comments('&sort=low&per_page=3');
    expect(runsOf(first)).toEqual([badToo.runId, bad.runId, middle.runId]);
    expect(first).toMatchObject({ total: 4, page: 1, per_page: 3 });
    expect(runsOf(await comments('&sort=low&per_page=3&page=2'))).toEqual([good.runId]);
    expect(runsOf(await comments('&per_page=3'))).toEqual([good.runId, middle.runId, badToo.runId]);
  });

  it('answers a page after the last one with the last page', async () => {
    const r = await comments('&per_page=3&page=99');
    expect(r.page).toBe(2);
    expect(r.rows).toHaveLength(1);
  });

  it('pages reviews written in the same millisecond without skipping or repeating any', async () => {
    await resetPlayerData();
    const made = [await reviewed(5), await reviewed(5), await reviewed(5)].map((r) => r.runId);
    await getPool().query('UPDATE run_reviews SET created_at = ? WHERE run_id IN (?)', [addMinutes(now(), -15), made]);
    for (const sort of ['new', 'low']) {
      const seen: number[] = [];
      for (const page of [1, 2, 3]) seen.push(...runsOf(await comments(`&sort=${sort}&per_page=1&page=${page}`)));
      expect(seen).toEqual([...made].reverse());
    }
  });

  it('refuses stars, orders and pages that do not exist', async () => {
    for (const wrong of ['stars=0', 'stars=6', 'stars=x', 'sort=name', 'page=0', 'per_page=51', 'text=yes'])
      await admin.get(`/api/admin/feedback/comments?${DAY}&${wrong}`).expect(400);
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
