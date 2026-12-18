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

    const today = (await admin.get('/api/admin/feedback?days=1').expect(200)).body;
    expect(today).toMatchObject({ from: '2027-01-15', to: '2027-01-15', reviews: 3, finished_runs: 4 });
    expect(today.avg_stars).toBe(3.3);
    expect(today.stars).toEqual([1, 0, 0, 1, 1]);
    expect(today.fav).toEqual([
      { station_id: 8, game: await gameOf(8), n: 2 },
      { station_id: 3, game: await gameOf(3), n: 1 },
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
    await reviewedAt(a.runId, 30);
    await reviewedAt(b.runId, 20);
    await reviewedAt(c.runId, 10);

    const all = (await admin.get('/api/admin/feedback/comments?days=1&limit=2').expect(200)).body;
    expect(all.counts).toEqual({ all: 3, text: 2, low: 2 });
    expect(all.rows.map((r: { run_id: number }) => r.run_id)).toEqual([c.runId, b.runId]);
    expect(all.rows[0]).toMatchObject({
      nickname: c.me.nickname,
      stars: 1,
      stations: 2,
      fav_game: await gameOf(8),
      comment: 'ร้อนมาก',
    });
    expect(typeof all.next).toBe('string');
    const rest = (await admin.get(`/api/admin/feedback/comments?days=1&limit=2&before=${all.next}`).expect(200)).body;
    expect(rest.rows.map((r: { run_id: number }) => r.run_id)).toEqual([a.runId]);
    expect(rest.next).toBeNull();

    const text = (await admin.get('/api/admin/feedback/comments?days=1&filter=text').expect(200)).body;
    expect(text.rows.map((r: { run_id: number }) => r.run_id)).toEqual([c.runId, a.runId]);
    const low = (await admin.get('/api/admin/feedback/comments?days=1&filter=low').expect(200)).body;
    expect(low.rows.map((r: { run_id: number }) => r.run_id)).toEqual([c.runId, b.runId]);
  });

  it('puts a late review of an earlier run above earlier reviews of later runs', async () => {
    await resetPlayerData();
    const early = await reviewed(4, { comment: 'มาเขียนทีหลัง' });
    const later = await reviewed(5);
    const last = await reviewed(3);
    await reviewedAt(later.runId, 50);
    await reviewedAt(last.runId, 40);
    await reviewedAt(early.runId, 5);

    const page1 = (await admin.get('/api/admin/feedback/comments?days=1&limit=1').expect(200)).body;
    expect(page1.rows.map((r: { run_id: number }) => r.run_id)).toEqual([early.runId]);
    const page2 = (await admin.get(`/api/admin/feedback/comments?days=1&limit=1&before=${page1.next}`).expect(200))
      .body;
    expect(page2.rows.map((r: { run_id: number }) => r.run_id)).toEqual([last.runId]);
    const page3 = (await admin.get(`/api/admin/feedback/comments?days=1&limit=1&before=${page2.next}`).expect(200))
      .body;
    expect(page3.rows.map((r: { run_id: number }) => r.run_id)).toEqual([later.runId]);
    expect(page3.next).not.toBeNull();
    const page4 = (await admin.get(`/api/admin/feedback/comments?days=1&limit=1&before=${page3.next}`).expect(200))
      .body;
    expect(page4.rows).toEqual([]);
    expect(page4.next).toBeNull();
  });

  it('pages reviews written in the same millisecond without skipping or repeating any', async () => {
    await resetPlayerData();
    const a = await reviewed(5);
    const b = await reviewed(4);
    const c = await reviewed(3);
    await getPool().query('UPDATE run_reviews SET created_at = ? WHERE run_id IN (?, ?, ?)', [
      addMinutes(now(), -15),
      a.runId,
      b.runId,
      c.runId,
    ]);
    const seen: number[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 4; i++) {
      const url: string = `/api/admin/feedback/comments?days=1&limit=1${cursor ? `&before=${cursor}` : ''}`;
      const page: AdminFeedbackComments = (await admin.get(url).expect(200)).body;
      seen.push(...page.rows.map((r) => r.run_id));
      cursor = page.next;
      if (!cursor) break;
    }
    expect(seen).toEqual([c.runId, b.runId, a.runId]);
  });

  it('rejects a cursor it did not hand out', async () => {
    await admin.get('/api/admin/feedback/comments?days=1&before=abc').expect(400);
    await admin.get('/api/admin/feedback/comments?days=1&before=12').expect(400);
    await admin.get('/api/admin/feedback/comments?days=1&before=999999999999999_1').expect(400);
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
