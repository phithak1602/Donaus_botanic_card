import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import type { ResultSetHeader } from 'mysql2/promise';
import type { RewardsResponse, TreeClaimView } from '@bcq/shared';
import { createApp } from '../src/app';
import * as db from '../src/db';
import { closePool, getPool, one, q } from '../src/db';
import * as ledger from '../src/lib/ledger';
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
const NEXT_DAY = '2027-01-16';
const SHOP_LOGIN = 'test_tree_shop';
const SHOP_PASSWORD = 'tree-shop-pass-123';
let original = '';
let seq = 0;
let cashier: ReturnType<typeof request.agent>;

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
  await getPool().query('DELETE FROM shop_staff WHERE login = ?', [SHOP_LOGIN]);
  await getPool().query("DELETE FROM shops WHERE name_th = 'ทดสอบ จุดรับต้นไม้'");
  const [shop] = await getPool().query<ResultSetHeader>(
    "INSERT INTO shops (name_th, shop_kind, active) VALUES ('ทดสอบ จุดรับต้นไม้', 'plants', 1)",
  );
  await getPool().query(
    'INSERT INTO shop_staff (shop_id, display_name, login, password_hash, active) VALUES (?, ?, ?, ?, 1)',
    [shop.insertId, 'พนักงานต้นไม้', SHOP_LOGIN, await bcrypt.hash(SHOP_PASSWORD, 4)],
  );
  cashier = request.agent(app);
  await cashier.post('/api/shop/auth/login').send({ username: SHOP_LOGIN, password: SHOP_PASSWORD }).expect(200);
});

beforeEach(async () => {
  setBangkokTime('10:00');
  await getPool().query('DELETE FROM redemptions WHERE tree_day IS NOT NULL');
  await getPool().query('DELETE FROM tree_days');
  await getPool().query("UPDATE settings SET setting_value = ? WHERE setting_key = 'tree_exchange'", [original]);
  await setTrees({ enabled: true, start_date: TEST_DAY, first_day: 20 });
});

afterEach(() => {
  resetClock();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await getPool().query("UPDATE settings SET setting_value = ? WHERE setting_key = 'tree_exchange'", [original]);
  await reloadSettings();
  await getPool().query('DELETE FROM tree_days');
  await getPool().query('DELETE FROM shop_staff WHERE login = ?', [SHOP_LOGIN]);
  await getPool().query("DELETE FROM shops WHERE name_th = 'ทดสอบ จุดรับต้นไม้'");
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

const claim = (token: string) => request(app).post(`/api/trees/claim/${token}`);
const claimView = (token: string) => request(app).get(`/api/trees/claim/${token}`);

async function treeDay(day: string) {
  return one<{ quota: number; price_gp: number; given: number }>(
    getPool(),
    'SELECT quota, price_gp, given FROM tree_days WHERE day = ?',
    [day],
  );
}

async function ledgerRows(userId: number) {
  return q<{ delta: number; ref_id: number }>(
    getPool(),
    "SELECT delta, ref_id FROM gp_ledger WHERE user_id = ? AND reason = 'redeem'",
    [userId],
  );
}

async function balanceOf(userId: number) {
  const r = await one<{ b: number }>(
    getPool(),
    'SELECT COALESCE(SUM(delta), 0) AS b FROM gp_ledger WHERE user_id = ?',
    [userId],
  );
  return Number(r?.b ?? 0);
}

async function issued(p: Player): Promise<string> {
  const r = await p.redeem().expect(201);
  return String(r.body.token);
}

describe('tree claim link', () => {
  it('shows the QR without a login', async () => {
    const p = await player();
    const token = await issued(p);
    const r = await claimView(token).expect(200);
    const v = r.body as TreeClaimView;
    const user = await one<{ nickname: string; phone: string }>(
      getPool(),
      'SELECT nickname, phone FROM users WHERE id = ?',
      [p.id],
    );
    expect(v).toMatchObject({
      status: 'issued',
      nickname: user!.nickname,
      phone_last4: user!.phone.slice(-4),
      redeemed_at: null,
    });
    expect(v.reward_name).toBeTruthy();
    expect(v.seconds_left).toBeGreaterThan(890);
    expect(v.seconds_left).toBeLessThanOrEqual(900);
    expect(r.headers['cache-control']).toBe('no-store');
  });

  it('hands the tree over: deducts the price once, counts it and writes the audit', async () => {
    const p = await player();
    const token = await issued(p);
    const r = await claim(token).set('User-Agent', 'tree-test-phone').expect(200);
    expect((r.body as TreeClaimView).status).toBe('redeemed');
    expect((r.body as TreeClaimView).redeemed_at).toBeTruthy();
    expect(await balanceOf(p.id)).toBe(1_000);
    expect((await ledgerRows(p.id)).map((x) => Number(x.delta))).toEqual([-9000]);
    expect(await treeDay(TEST_DAY)).toMatchObject({ given: 1 });
    const row = await one<{ id: number; shop_id: number | null; shop_staff_id: number | null; status: string }>(
      getPool(),
      'SELECT id, shop_id, shop_staff_id, status FROM redemptions WHERE token = ?',
      [token],
    );
    expect(row).toMatchObject({ shop_id: null, shop_staff_id: null, status: 'redeemed' });
    const log = await one<{ actor_type: string; actor_id: number | null; payload: unknown }>(
      getPool(),
      "SELECT actor_type, actor_id, payload FROM audit_log WHERE action = 'tree_claim' AND target = ?",
      [`redemption:${row!.id}`],
    );
    expect(log).toMatchObject({ actor_type: 'system', actor_id: null });
    const payload = typeof log!.payload === 'string' ? JSON.parse(log!.payload) : log!.payload;
    expect(payload).toMatchObject({ ua: 'tree-test-phone' });
    expect(payload.ip).toBeTruthy();

    const again = await claim(token).expect(409);
    expect(again.body.error.code).toBe('REDEEM_USED');
    expect((await claimView(token).expect(200)).body.status).toBe('redeemed');
    expect(await ledgerRows(p.id)).toHaveLength(1);
    expect(await treeDay(TEST_DAY)).toMatchObject({ given: 1 });
  });

  it('still answers 200 when the balance read after the handover fails', async () => {
    const p = await player();
    const token = await issued(p);
    const realBalance = ledger.balance;
    vi.spyOn(ledger, 'balance').mockImplementation((d, id) =>
      d === getPool() ? Promise.reject(new Error('lost connection')) : realBalance(d, id),
    );
    const r = await claim(token).expect(200);
    expect(r.body as TreeClaimView).toMatchObject({ status: 'redeemed' });
    expect((r.body as TreeClaimView).redeemed_at).toBeTruthy();
    vi.restoreAllMocks();
    expect(await ledgerRows(p.id)).toHaveLength(1);
    expect(await treeDay(TEST_DAY)).toMatchObject({ given: 1 });
  });

  it('answers a bare redeemed view when the claim view read after the handover fails', async () => {
    const p = await player();
    const token = await issued(p);
    const realOne = db.one;
    vi.spyOn(db, 'one').mockImplementation((conn, sql, params) =>
      sql.includes('AS reward_name') ? Promise.reject(new Error('lost connection')) : realOne(conn, sql, params),
    );
    const r = await claim(token).expect(200);
    const v = r.body as TreeClaimView;
    expect(v.status).toBe('redeemed');
    expect(new Date(v.redeemed_at ?? '').toISOString()).toBe(v.redeemed_at);
    expect(JSON.stringify(r.body)).not.toContain('lost connection');
    vi.restoreAllMocks();
    expect(await ledgerRows(p.id)).toHaveLength(1);
    expect(await treeDay(TEST_DAY)).toMatchObject({ given: 1 });
  });

  it('lets only one of two claims at once through', async () => {
    const p = await player();
    const token = await issued(p);
    const res = await Promise.all([claim(token), claim(token)]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(res.find((r) => r.status === 409)?.body.error.code).toBe('REDEEM_USED');
    expect(await ledgerRows(p.id)).toHaveLength(1);
    expect(await treeDay(TEST_DAY)).toMatchObject({ given: 1 });
  });

  it('says an expired QR expired', async () => {
    const p = await player();
    const token = await issued(p);
    setBangkokTime('10:16');
    expect((await claimView(token).expect(200)).body.status).toBe('expired');
    const r = await claim(token).expect(409);
    expect(r.body.error.code).toBe('REDEEM_EXPIRED');
    expect(await ledgerRows(p.id)).toHaveLength(0);
  });

  it('refuses a discount QR, a short code and a malformed token', async () => {
    const p = await player();
    const d = await request(app)
      .post('/api/redemptions')
      .set('Cookie', `${COOKIE.player}=${sign({ aud: 'player', sub: p.id })}`)
      .send({ kind: 'discount', gp: 1000 });
    if (d.status === 201) {
      expect((await claimView(d.body.token).expect(404)).body.error.code).toBe('REDEEM_NOT_FOUND');
      expect((await claim(d.body.token).expect(404)).body.error.code).toBe('REDEEM_NOT_FOUND');
      const st = await one<{ status: string }>(getPool(), 'SELECT status FROM redemptions WHERE token = ?', [
        d.body.token,
      ]);
      expect(st?.status).toBe('issued');
    } else {
      expect(d.body.error.code).toBe('DISCOUNT_OFF');
    }
    const token = await issued(await player());
    const short = token.slice(0, 8);
    expect((await claimView(short).expect(404)).body.error.code).toBe('REDEEM_NOT_FOUND');
    expect((await claim(short).expect(404)).body.error.code).toBe('REDEEM_NOT_FOUND');
    expect((await claim(`${token.slice(0, 42)}!`).expect(404)).body.error.code).toBe('REDEEM_NOT_FOUND');
    expect((await claim('A'.repeat(43)).expect(404)).body.error.code).toBe('REDEEM_NOT_FOUND');
  });

  it('still hands over a live QR at its stored price after the tree is switched off', async () => {
    const p = await player();
    const token = await issued(p);
    await setTrees({ enabled: false, start_price: 12000 });
    await claim(token).expect(200);
    expect((await ledgerRows(p.id)).map((x) => Number(x.delta))).toEqual([-9000]);
    expect(await treeDay(TEST_DAY)).toMatchObject({ given: 1 });
  });

  it('closed claim link: 403 on both routes, while the shop scanner still confirms the tree', async () => {
    const p = await player();
    const token = await issued(p);
    await setTrees({ open_claim: false });
    expect((await claimView(token).expect(403)).body.error.code).toBe('TREE_CLAIM_CLOSED');
    expect((await claim(token).expect(403)).body.error.code).toBe('TREE_CLAIM_CLOSED');
    const view = await cashier.get(`/api/shop/redemptions/${token}`).expect(200);
    expect(view.body.reward).toMatchObject({ id: TREE_REWARD, kind: 'tree' });
    await cashier.post(`/api/shop/redemptions/${token}/confirm`).send({}).expect(200);
    expect((await ledgerRows(p.id)).map((x) => Number(x.delta))).toEqual([-9000]);
    expect(await treeDay(TEST_DAY)).toMatchObject({ given: 1 });
    const stock = await one<{ stock: number | null }>(getPool(), 'SELECT stock FROM rewards WHERE id = ?', [
      TREE_REWARD,
    ]);
    expect(stock?.stock).toBeNull();
  });

  it('the shop scanner refuses a tree QR once the day quota is given', async () => {
    await setTrees({ first_day: 1 });
    const p = await player();
    const token = await issued(p);
    await getPool().query('UPDATE tree_days SET given = quota WHERE day = ?', [TEST_DAY]);
    const r = await cashier.post(`/api/shop/redemptions/${token}/confirm`).send({}).expect(409);
    expect(r.body.error.code).toBe('TREE_SOLD_OUT_TODAY');
    expect(await ledgerRows(p.id)).toHaveLength(0);
    const st = await one<{ status: string }>(getPool(), 'SELECT status FROM redemptions WHERE token = ?', [token]);
    expect(st?.status).toBe('issued');
  });

  it('a QR from 23:58 claimed at 00:02 counts on the day it was issued', async () => {
    await setTrees({ first_day: 1, per_day: 10 });
    const a = await player(20_000);
    setBangkokTime('23:58');
    const token = await issued(a);
    setBangkokTime('00:01', NEXT_DAY);
    const b = await player();
    await treeOf(b);
    expect(await treeDay(NEXT_DAY)).toEqual({ quota: 10, price_gp: 9900, given: 0 });
    setBangkokTime('00:02', NEXT_DAY);
    await claim(token).expect(200);
    expect(await treeDay(TEST_DAY)).toMatchObject({ given: 1 });
    expect(await treeDay(NEXT_DAY)).toMatchObject({ given: 0 });
    const again = await a.redeem().expect(201);
    expect(again.body.gp).toBe(9900);
  });

  it('a live QR from yesterday counts toward the total when today row is made', async () => {
    await setTrees({ first_day: 3, total: 3 });
    const a = await player();
    setBangkokTime('23:58');
    const token = await issued(a);
    await getPool().query('UPDATE tree_days SET given = 2 WHERE day = ?', [TEST_DAY]);
    setBangkokTime('00:01', NEXT_DAY);
    await treeOf(await player());
    expect(await treeDay(NEXT_DAY)).toMatchObject({ quota: 0, given: 0 });
    setBangkokTime('00:02', NEXT_DAY);
    await claim(token).expect(200);
    expect(await treeDay(TEST_DAY)).toMatchObject({ given: 3 });
  });

  it('making today row waits for a handover still running on yesterday row', async () => {
    await setTrees({ first_day: 2, per_day: 10, total: 2 });
    const a = await player();
    setBangkokTime('23:58');
    await issued(a);
    const conn = await getPool().getConnection();
    try {
      await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await conn.beginTransaction();
      await conn.query('SELECT day FROM tree_days WHERE day = ? FOR UPDATE', [TEST_DAY]);
      await conn.query('UPDATE tree_days SET given = given + 1 WHERE day = ?', [TEST_DAY]);
      setBangkokTime('00:01', NEXT_DAY);
      const view = treeOf(await player());
      await new Promise((r) => setTimeout(r, 300));
      await conn.commit();
      await view;
    } finally {
      conn.release();
    }
    expect(await treeDay(NEXT_DAY)).toMatchObject({ quota: 0, given: 0 });
  });

  it('a QR from yesterday is refused once the total is given', async () => {
    await setTrees({ first_day: 2, total: 2 });
    const a = await player();
    const b = await player();
    setBangkokTime('23:58');
    const first = await issued(a);
    const second = await issued(b);
    setBangkokTime('00:01', NEXT_DAY);
    await setTrees({ total: 1 });
    expect(await treeOf(await player())).toMatchObject({ left_today: 0 });
    expect(await treeDay(NEXT_DAY)).toMatchObject({ quota: 0 });
    await claim(first).expect(200);
    const r = await claim(second).expect(409);
    expect(r.body.error.code).toBe('TREE_ALL_GIVEN');
    expect(await ledgerRows(b.id)).toHaveLength(0);
    expect(await treeDay(TEST_DAY)).toMatchObject({ given: 1 });
  });

  it('a QR from yesterday is handed over while the total is not reached', async () => {
    await setTrees({ first_day: 1, total: 1 });
    const a = await player();
    setBangkokTime('23:58');
    const old = await issued(a);
    setBangkokTime('00:01', NEXT_DAY);
    await treeOf(await player());
    expect(await treeDay(NEXT_DAY)).toBeTruthy();
    await claim(old).expect(200);
    expect(await treeDay(TEST_DAY)).toMatchObject({ given: 1 });
  });
});
