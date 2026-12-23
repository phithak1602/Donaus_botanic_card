import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { RewardsResponse } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, getPool, one } from '../src/db';
import { COOKIE, sign } from '../src/lib/auth';
import { now as serverNow } from '../src/lib/time';
import { reloadSettings } from '../src/settings';
import {
  insertPlay,
  insertUser,
  newPhone,
  paidSolo,
  resetClock,
  resetPlayerData,
  setBangkokTime,
  TEST_DAY,
} from './helpers';

const app = createApp();
const TREE_REWARD = 7;
let original = '';
let seq = 0;

interface Player {
  id: number;
  get: () => request.Test;
  redeem: () => request.Test;
}

async function setTrees(patch: Record<string, unknown>) {
  await getPool().query(
    "UPDATE settings SET setting_value = JSON_MERGE_PATCH(setting_value, ?) WHERE setting_key = 'tree_exchange'",
    [JSON.stringify(patch)],
  );
  await reloadSettings();
}

async function giveGp(userId: number, delta: number) {
  await getPool().query("INSERT INTO gp_ledger (user_id, delta, reason, note) VALUES (?, ?, 'staff_adjust', 'test')", [
    userId,
    delta,
  ]);
}

function asPlayer(id: number): Player {
  const cookie = `${COOKIE.player}=${sign({ aud: 'player', sub: id })}`;
  return {
    id,
    get: () => request(app).get('/api/rewards').set('Cookie', cookie),
    redeem: () =>
      request(app).post('/api/redemptions').set('Cookie', cookie).send({ kind: 'item', reward_id: TREE_REWARD }),
  };
}

async function player(gp = 10_000, phone = newPhone()): Promise<Player> {
  seq += 1;
  const id = await insertUser(phone, `ต้นไม้${seq}`);
  if (gp) await giveGp(id, gp);
  return asPlayer(id);
}

async function treeOf(p: Player) {
  const r = await p.get().expect(200);
  return (r.body as RewardsResponse).tree;
}

beforeAll(async () => {
  await resetPlayerData();
  const row = await one<{ v: string }>(
    getPool(),
    "SELECT CAST(setting_value AS CHAR) AS v FROM settings WHERE setting_key = 'tree_exchange'",
  );
  original = row!.v;
});

beforeEach(async () => {
  setBangkokTime('10:00');
  await getPool().query('DELETE FROM redemptions WHERE tree_day IS NOT NULL');
  await getPool().query('DELETE FROM tree_days');
  await setTrees({ enabled: true, start_date: TEST_DAY, first_day: 20 });
});

afterEach(() => resetClock());

afterAll(async () => {
  await getPool().query("UPDATE settings SET setting_value = ? WHERE setting_key = 'tree_exchange'", [original]);
  await reloadSettings();
  await getPool().query('DELETE FROM tree_days');
  await resetPlayerData();
  await closePool();
});

describe('GET /rewards tree view', () => {
  it('shows today price and quota, and keeps the tree out of the item list', async () => {
    const p = await player();
    const r = await p.get().expect(200);
    const body = r.body as RewardsResponse;
    expect(body.tree).toMatchObject({
      reward_id: TREE_REWARD,
      price_gp: 9000,
      left_today: 20,
      total: 100,
      given_total: 0,
      block: null,
      missing_gp: 0,
    });
    expect(body.tree?.name.th).toBeTruthy();
    expect(body.items.map((i) => i.id)).not.toContain(TREE_REWARD);
    const day = await one<{ quota: number; price_gp: number }>(
      getPool(),
      'SELECT quota, price_gp FROM tree_days WHERE day = ?',
      [TEST_DAY],
    );
    expect(day).toEqual({ quota: 20, price_gp: 9000 });
  });

  it('is null before the start date and while the tree is off', async () => {
    const p = await player();
    await setTrees({ start_date: '2027-01-16' });
    expect(await treeOf(p)).toBeNull();
    await setTrees({ start_date: TEST_DAY, enabled: false });
    expect(await treeOf(p)).toBeNull();
    const r = await p.redeem().expect(404);
    expect(r.body.error.code).toBe('REWARD_NOT_FOUND');
  });

  it('tells how much GP is missing', async () => {
    const p = await player(8_500);
    const tree = await treeOf(p);
    expect(tree).toMatchObject({ block: 'GP_NOT_ENOUGH', missing_gp: 500 });
  });
});

describe('POST /redemptions for the tree', () => {
  it('issues a QR at today price that lasts 15 minutes and keeps the issue day', async () => {
    const p = await player();
    const r = await p.redeem().expect(201);
    expect(r.body.gp).toBe(9000);
    const minutes = (new Date(r.body.expires_at).getTime() - serverNow().getTime()) / 60_000;
    expect(minutes).toBeGreaterThan(14.9);
    expect(minutes).toBeLessThanOrEqual(15);
    const row = await one<{ tree_day: string; gp_used: number }>(
      getPool(),
      "SELECT DATE_FORMAT(tree_day, '%Y-%m-%d') AS tree_day, gp_used FROM redemptions WHERE token = ?",
      [r.body.token],
    );
    expect(row).toEqual({ tree_day: TEST_DAY, gp_used: 9000 });
    expect(await treeOf(p)).toMatchObject({ left_today: 19, block: 'TREE_PHONE_LIMIT' });
  });

  it('takes the price from the day row, not from rewards.cost_gp', async () => {
    await getPool().query('UPDATE rewards SET cost_gp = 50 WHERE id = ?', [TREE_REWARD]);
    try {
      const p = await player();
      const r = await p.redeem().expect(201);
      expect(r.body.gp).toBe(9000);
      const poor = await player(100);
      const e = await poor.redeem().expect(409);
      expect(e.body.error.code).toBe('GP_NOT_ENOUGH');
      expect(e.body.error.details).toEqual({ available: 100 });
    } finally {
      await getPool().query('UPDATE rewards SET cost_gp = 9000 WHERE id = ?', [TREE_REWARD]);
    }
  });

  it('allows one tree per phone per day', async () => {
    const phone = newPhone();
    const a = await player(10_000, phone);
    const b = await player(10_000, phone);
    await a.redeem().expect(201);
    const r = await b.redeem().expect(409);
    expect(r.body.error.code).toBe('TREE_PHONE_LIMIT');
  });

  it('lets only one of two players on one phone through when they redeem at once', async () => {
    const phone = newPhone();
    const a = await player(10_000, phone);
    const b = await player(10_000, phone);
    const res = await Promise.all([a.redeem(), b.redeem()]);
    const codes = res.map((r) => r.status).sort();
    expect(codes).toEqual([201, 409]);
    expect(res.find((r) => r.status === 409)?.body.error.code).toBe('TREE_PHONE_LIMIT');
  });

  it('never issues past the quota when many players redeem at once', async () => {
    await setTrees({ first_day: 2 });
    const players = await Promise.all([1, 2, 3, 4, 5].map(() => player()));
    const res = await Promise.all(players.map((p) => p.redeem()));
    const codes = res.map((r) => r.status).sort();
    expect(codes).toEqual([201, 201, 409, 409, 409]);
    for (const r of res.filter((x) => x.status === 409)) expect(r.body.error.code).toBe('TREE_SOLD_OUT_TODAY');
  });

  it('issues to every player when many redeem at once on a day with no row yet', async () => {
    const players = await Promise.all([1, 2, 3, 4, 5, 6].map(() => player()));
    const res = await Promise.all(players.map((p) => p.redeem()));
    expect(res.map((r) => r.status)).toEqual([201, 201, 201, 201, 201, 201]);
    const day = await one<{ n: number }>(getPool(), 'SELECT COUNT(*) AS n FROM tree_days');
    expect(Number(day?.n)).toBe(1);
  });

  it('refuses a player with a play waiting for review', async () => {
    const p = await paidSolo(app);
    await giveGp(p.me.id, 10_000);
    await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 1, reviewStatus: 'pending' });
    const me = asPlayer(p.me.id);
    expect(await treeOf(me)).toMatchObject({ block: 'TREE_REVIEW_PENDING' });
    const r = await me.redeem().expect(409);
    expect(r.body.error.code).toBe('TREE_REVIEW_PENDING');
  });

  it('refuses a player without enough GP', async () => {
    const p = await player(8_999);
    const r = await p.redeem().expect(409);
    expect(r.body.error.code).toBe('GP_NOT_ENOUGH');
    expect(r.body.error.details).toEqual({ available: 8_999 });
  });

  it('counts live QRs against the day quota', async () => {
    await setTrees({ first_day: 1 });
    const a = await player();
    await a.redeem().expect(201);
    const b = await player();
    expect(await treeOf(b)).toMatchObject({ left_today: 0, block: 'TREE_SOLD_OUT_TODAY' });
    const r = await b.redeem().expect(409);
    expect(r.body.error.code).toBe('TREE_SOLD_OUT_TODAY');
  });

  it('says all trees are given once the total is reached', async () => {
    await getPool().query(
      "INSERT INTO tree_days (day, quota, price_gp, given, created_at) VALUES ('2027-01-14', 100, 9000, 100, UTC_TIMESTAMP(3))",
    );
    const p = await player();
    expect(await treeOf(p)).toMatchObject({ left_today: 0, given_total: 100, block: 'TREE_ALL_GIVEN' });
    const r = await p.redeem().expect(409);
    expect(r.body.error.code).toBe('TREE_ALL_GIVEN');
  });

  it('turned off: no tree and no QR', async () => {
    await setTrees({ enabled: false });
    const p = await player();
    expect(await treeOf(p)).toBeNull();
    const r = await p.redeem().expect(404);
    expect(r.body.error.code).toBe('REWARD_NOT_FOUND');
  });
});
