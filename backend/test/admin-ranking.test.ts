import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { AdminRanking, Mode } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, getPool } from '../src/db';
import { clearLeaderboardCache } from '../src/modules/leaderboard';
import {
  insertPlay,
  paidSolo,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
  staffAgent,
  TEST_DAY,
  type Agent,
} from './helpers';

const app = createApp();
const OLD = 'ฤดูกาลเก่าของอันดับ';
let staff: Agent;

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
  staff = await staffAgent(app, 'test_ranking_staff', 'staff');
  await getPool().query('DELETE FROM seasons WHERE name_th = ?', [OLD]);
});
beforeEach(async () => {
  setBangkokTime('14:00');
  await resetPlayerData();
  clearLeaderboardCache();
});
afterEach(async () => {
  resetClock();
  await resetPlayerData();
  await getPool().query('DELETE FROM seasons WHERE name_th = ?', [OLD]);
});
afterAll(async () => {
  await resetPlayerData();
  await resetStaffData();
  await closePool();
});

async function oldSeason(): Promise<number> {
  const db = getPool();
  await db.query(
    "INSERT INTO seasons (name_th, starts_at, ends_at, status) VALUES (?, '2026-01-01', '2026-03-31', 'ended')",
    [OLD],
  );
  const [rows] = await db.query('SELECT id FROM seasons WHERE name_th = ?', [OLD]);
  return Number((rows as { id: number }[])[0].id);
}

async function played(name: string, score: number, mode: Mode = 'medium', over: { open?: boolean } = {}) {
  const p = await paidSolo(app);
  const db = getPool();
  await db.query('UPDATE users SET nickname = ? WHERE id = ?', [name, p.me.id]);
  await db.query(
    `UPDATE runs SET run_score = ?, play_mode = ?, play_date = ?,
            completed_at = ${over.open ? 'NULL' : 'UTC_TIMESTAMP(3)'} WHERE id = ?`,
    [score, mode, TEST_DAY, p.runId],
  );
  return p;
}

const ranking = async (query = ''): Promise<AdminRanking> =>
  (await staff.get(`/api/admin/ranking${query}`).expect(200)).body;
const names = (r: AdminRanking) => r.rows.map((x) => [x.rank, x.nickname, x.score]);

describe('GET /admin/ranking', () => {
  it('needs a staff session', async () => {
    await request(app).get('/api/admin/ranking').expect(401);
  });

  it('gives the best score of every player in one mode of the season, with a masked phone', async () => {
    const top = await played('ใบเตย', 21000);
    await played('มะลิ', 18000, 'medium', { open: true });
    await played('ข้าวหอม', 25000, 'hard');
    const r = await ranking('?mode=medium');
    expect(names(r)).toEqual([
      [1, 'ใบเตย', 21000],
      [2, 'มะลิ', 18000],
    ]);
    expect(r.rows[0]).toMatchObject({
      user_id: top.me.id,
      phone_masked: `08x-xxx-${top.phone.slice(-4)}`,
      play_date: TEST_DAY,
      completed: true,
    });
    expect(r.rows[1].completed).toBe(false);
    expect(JSON.stringify(r)).not.toContain(top.phone);
    expect([r.mode, r.total, r.held, r.page]).toEqual(['medium', 2, 0, 1]);
    expect(names(await ranking('?mode=hard'))).toEqual([[1, 'ข้าวหอม', 25000]]);
  });

  it('shows another season or every season', async () => {
    const past = await played('คนเก่า', 29000);
    await played('คนใหม่', 20000);
    const old = await oldSeason();
    await getPool().query('UPDATE runs SET season_id = ? WHERE id = ?', [old, past.runId]);
    expect(names(await ranking('?mode=medium'))).toEqual([[1, 'คนใหม่', 20000]]);
    const before = await ranking(`?mode=medium&season=${old}`);
    expect(before.season).toBe(old);
    expect(names(before)).toEqual([[1, 'คนเก่า', 29000]]);
    expect(before.seasons.find((s) => s.id === old)?.name_th).toBe(OLD);
    const all = await ranking('?mode=medium&season=all');
    expect(all.season).toBeNull();
    expect(names(all).map((x) => x[1])).toEqual(['คนเก่า', 'คนใหม่']);
  });

  it('leaves out scores and names that wait for a check and says how many', async () => {
    const p = await played('รอตรวจ', 30000);
    await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 1, reviewStatus: 'pending' });
    await played('ผ่านแล้ว', 12000);
    const r = await ranking('?mode=medium');
    expect(names(r)).toEqual([[1, 'ผ่านแล้ว', 12000]]);
    expect(r.held).toBe(1);
  });

  it('says how many stations each player has played out of all of them', async () => {
    const p = await played('ครึ่งทาง', 15000, 'medium', { open: true });
    for (const stationId of [1, 2, 3]) await insertPlay({ userId: p.me.id, runId: p.runId, stationId });
    await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 2 });
    await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 4, reviewStatus: 'voided' });
    const [[{ n }]] = (await getPool().query('SELECT COUNT(*) AS n FROM stations')) as unknown as [{ n: number }[]];
    const r = await ranking('?mode=medium');
    expect(r.rows[0]).toMatchObject({ nickname: 'ครึ่งทาง', completed: false, stations_played: 3 });
    expect(r.stations_total).toBe(Number(n));
  });

  it('is given a page at a time', async () => {
    for (let i = 0; i < 22; i += 1) await played(`คน${i}`, 20000 - i * 100);
    const second = await ranking('?mode=medium&page=2');
    expect([second.total, second.per_page, second.rows.length]).toEqual([22, 20, 2]);
    expect(second.rows[0].rank).toBe(21);
    expect((await ranking('?mode=medium&page=9')).rows).toEqual([]);
  });

  it('refuses unknown values', async () => {
    await staff.get('/api/admin/ranking?mode=expert').expect(400);
    await staff.get('/api/admin/ranking?season=abc').expect(400);
    await staff.get('/api/admin/ranking?page=0').expect(400);
    await staff.get('/api/admin/ranking?season=999999').expect(404);
  });
});
