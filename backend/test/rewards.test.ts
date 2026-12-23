// Phase 5a · GP history, rewards, redemption QR (player) and the shop app (03 §7, 04 §5 §8, 07, 08).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as ioClient } from 'socket.io-client';
import { REDEMPTION_EVENT, REDEMPTION_NAMESPACE, REDEMPTION_WATCH, zonedTimeToUtc } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, getPool, one, q } from '../src/db';
import { COOKIE, sign } from '../src/lib/auth';
import { setClockOffsetForTests } from '../src/lib/time';
import { attachRealtime } from '../src/realtime';
import { expireRedemptionsJob } from '../src/jobs/expire-redemptions';
import { normalizeShortCode, redeemToken } from '../src/modules/redemptions/service';
import { csvCell } from '../src/modules/shop';
import { ledgerSum, resetClock, resetPlayerData, setBangkokTime, signUp, TEST_DAY, type Agent } from './helpers';

const app = createApp();
const PASSWORD = 'shop-pass-1234';
let shopA = 0;
let shopB = 0;
let stockBackup: { id: number; stock: number | null }[] = [];

async function giveGp(userId: number, delta: number, note = 'test') {
  await getPool().query("INSERT INTO gp_ledger (user_id, delta, reason, note) VALUES (?, ?, 'staff_adjust', ?)", [
    userId,
    delta,
    note,
  ]);
}

async function createShop(name: string, kind = 'drink', active = 1) {
  const [r] = await getPool().query<any>(
    'INSERT INTO shops (name_th, name_en, shop_kind, active) VALUES (?, ?, ?, ?)',
    [name, `${name} EN`, kind, active],
  );
  return Number(r.insertId);
}

async function createShopStaff(shopId: number, login: string, active = 1) {
  const bcrypt = (await import('bcryptjs')).default;
  const [r] = await getPool().query<any>(
    'INSERT INTO shop_staff (shop_id, display_name, login, password_hash, active) VALUES (?, ?, ?, ?, ?)',
    [shopId, `พนักงาน ${login}`, login, await bcrypt.hash(PASSWORD, 4), active],
  );
  return Number(r.insertId);
}

async function shopAgent(login: string) {
  const agent = request.agent(app);
  await agent.post('/api/shop/auth/login').send({ username: login, password: PASSWORD }).expect(200);
  return agent;
}

/** Player with `gp` in the ledger. */
async function playerWith(gp: number) {
  const p = await signUp(app);
  if (gp) await giveGp(p.me.id, gp);
  return p;
}

/** Bangkok wall clock on TEST_DAY plus extra ms (the test clock keeps running after it is set). */
const clockAt = (time: string, plusMs = 0) =>
  setClockOffsetForTests(zonedTimeToUtc(TEST_DAY, time, 'Asia/Bangkok').getTime() + plusMs - Date.now());

const discountQr = (agent: Agent, gp: number) => agent.post('/api/redemptions').send({ kind: 'discount', gp });

let cashier: Agent;
let cashierB: Agent;

beforeAll(async () => {
  await resetPlayerData();
  await getPool().query("DELETE FROM shop_staff WHERE LEFT(login, 5) = 'test_'");
  await getPool().query("DELETE FROM shops WHERE LEFT(name_th, 6) = 'ทดสอบ'");
  stockBackup = await q<{ id: number; stock: number | null }>(getPool(), 'SELECT id, stock FROM rewards');
  shopA = await createShop('ทดสอบ ร้านกาแฟเรือนกระจก', 'drink');
  shopB = await createShop('ทดสอบ ร้านต้นไม้', 'plants');
  await createShop('ทดสอบ ร้านปิด', 'food', 0);
  await createShopStaff(shopA, 'test_shop_a');
  await createShopStaff(shopB, 'test_shop_b');
  await createShopStaff(shopA, 'test_shop_off', 0);
  cashier = await shopAgent('test_shop_a');
  cashierB = await shopAgent('test_shop_b');
});
beforeEach(() => setBangkokTime('10:00'));
afterEach(() => resetClock());
afterAll(async () => {
  for (const r of stockBackup)
    await getPool().query('UPDATE rewards SET stock = ?, active = 1 WHERE id = ?', [r.stock, r.id]);
  await resetPlayerData();
  await getPool().query("DELETE FROM shop_staff WHERE LEFT(login, 5) = 'test_'");
  await getPool().query("DELETE FROM shops WHERE LEFT(name_th, 6) = 'ทดสอบ'");
  await closePool();
});

describe('tokens', () => {
  it('token is 43 chars and its first 8 are a typeable short code', () => {
    const t = redeemToken();
    expect(t).toMatch(/^[0-9A-HJKMNP-TV-Z]{8}[A-Za-z0-9_-]{35}$/);
    expect(normalizeShortCode(`${t.slice(0, 4).toLowerCase()}-${t.slice(4, 8)}`)).toBe(t.slice(0, 8));
    expect(normalizeShortCode('O1IL-ABCD')).toBe('0111ABCD');
    expect(normalizeShortCode('ABCU1234')).toBeNull();
    expect(normalizeShortCode('ABC')).toBeNull();
  });
  it('csv cells defuse formulas and escape quotes', () => {
    expect(csvCell('=SUM(A1)')).toBe(`"'=SUM(A1)"`);
    expect(csvCell('a"b')).toBe('"a""b"');
    expect(csvCell(null)).toBe('""');
  });
});

describe('GET /me/gp-ledger', () => {
  it('pages newest first with a running balance, filters in/out', async () => {
    const p = await playerWith(0);
    for (const d of [100, 200, -50, 300, -25]) await giveGp(p.me.id, d);
    const a = await p.agent.get('/api/me/gp-ledger?limit=2').expect(200);
    expect(a.body.items.map((i: any) => i.delta)).toEqual([-25, 300]);
    expect(a.body.items.map((i: any) => i.balance_after)).toEqual([525, 550]);
    expect(a.body.gp_balance).toBe(525);
    expect(a.body.reserved).toBe(0);
    expect(a.body.items[0].reason).toBe('staff_adjust');
    expect(a.body.items[0].detail).toEqual({ note: 'test' });
    expect(a.body.expires_at).toBe('2027-03-31T16:59:59.999Z');
    expect(a.body.next_cursor).toBeTruthy();
    const b = await p.agent.get(`/api/me/gp-ledger?limit=2&cursor=${a.body.next_cursor}`).expect(200);
    expect(b.body.items.map((i: any) => [i.delta, i.balance_after])).toEqual([
      [-50, 250],
      [200, 300],
    ]);
    const c = await p.agent.get(`/api/me/gp-ledger?limit=2&cursor=${b.body.next_cursor}`).expect(200);
    expect(c.body.items.map((i: any) => i.delta)).toEqual([100]);
    expect(c.body.next_cursor).toBeNull();
    const out = await p.agent.get('/api/me/gp-ledger?filter=out').expect(200);
    expect(out.body.items.map((i: any) => [i.delta, i.balance_after])).toEqual([
      [-25, 525],
      [-50, 250],
    ]);
    const inn = await p.agent.get('/api/me/gp-ledger?filter=in').expect(200);
    expect(inn.body.items.every((i: any) => i.delta > 0)).toBe(true);
    // sum of every row == balance
    expect(await ledgerSum(p.me.id)).toBe(525);
  });
  it('needs a session and validates the cursor', async () => {
    await request(app).get('/api/me/gp-ledger').expect(401);
    const p = await playerWith(0);
    const r = await p.agent.get('/api/me/gp-ledger?cursor=abc').expect(400);
    expect(r.body.error.code).toBe('VALIDATION');
    const e = await p.agent.get('/api/me/gp-ledger').expect(200);
    expect(e.body.items).toEqual([]);
    expect(e.body.next_cursor).toBeNull();
  });
});

describe('GET /rewards, GET /shops', () => {
  it('shows balance, reserved GP, rate, rules and items from settings/DB', async () => {
    const p = await playerWith(1939);
    const r = await p.agent.get('/api/rewards').expect(200);
    expect(r.body.gp_balance).toBe(1939);
    expect(r.body.reserved).toBe(0);
    expect(r.body.available).toBe(1939);
    expect(r.body.available_baht).toBe(38);
    expect(r.body.rate).toEqual({ gp: 100, baht: 2 });
    expect(r.body.rules).toEqual({ min_gp: 500, step_gp: 100, max_percent_of_bill: 50, token_minutes: 5 });
    expect(r.body.options[0]).toBe(500);
    expect(r.body.options.at(-1)).toBe(1900);
    expect(r.body.items.map((i: any) => i.id)).toEqual([2, 3, 4, 5, 6, 7]);
    expect(r.body.wallpapers).toEqual([]);
    const drink = r.body.items.find((i: any) => i.cost_gp === 800);
    expect(drink).toMatchObject({ stock: 200, available: true, shop: null, image: null, owned: false });
    expect(drink.name.th).toBeTruthy();
    expect(r.body.items.find((i: any) => i.cost_gp === 2600).available).toBe(false);

    await discountQr(p.agent, 1000).expect(201);
    const r2 = await p.agent.get('/api/rewards').expect(200);
    expect(r2.body.reserved).toBe(1000);
    expect(r2.body.available).toBe(939);
    expect(r2.body.gp_balance).toBe(1939);
    expect(r2.body.pending).toHaveLength(1);
    expect(r2.body.options[0]).toBe(500);
    expect(r2.body.options.at(-1)).toBe(900);
  });
  it('lists active shops publicly', async () => {
    const r = await request(app).get('/api/shops').expect(200);
    const names = r.body.map((s: any) => s.name.th);
    expect(names).toContain('ทดสอบ ร้านกาแฟเรือนกระจก');
    expect(names).not.toContain('ทดสอบ ร้านปิด');
    expect(r.body.find((s: any) => s.id === shopB)).toMatchObject({ kind: 'plants', name: { en: 'ทดสอบ ร้านต้นไม้ EN' } });
  });
});

describe('POST /redemptions', () => {
  it('discount: min 500, steps of 100, within balance minus reserved', async () => {
    const p = await playerWith(1000);
    expect((await discountQr(p.agent, 400).expect(400)).body.error.code).toBe('REDEEM_MIN');
    expect((await discountQr(p.agent, 550).expect(400)).body.error.code).toBe('REDEEM_STEP');
    expect((await discountQr(p.agent, 1100).expect(409)).body.error.code).toBe('GP_NOT_ENOUGH');
    expect((await discountQr(p.agent, 12.5).expect(400)).body.error.code).toBe('VALIDATION');
    const a = await discountQr(p.agent, 600).expect(201);
    expect(a.body).toMatchObject({ kind: 'discount', gp: 600, baht: 12, reward: null });
    expect(a.body.token).toHaveLength(43);
    expect(a.body.short_code).toBe(a.body.token.slice(0, 8));
    expect(new Date(a.body.expires_at).getTime() - Date.now()).toBeGreaterThan(0);
    // 400 left after the reservation → a second 500 QR does not fit
    expect((await discountQr(p.agent, 500).expect(409)).body.error.code).toBe('GP_NOT_ENOUGH');
    // nothing was deducted
    expect(await ledgerSum(p.me.id)).toBe(1000);
    // cancelling releases the reservation
    const c = await p.agent.post(`/api/redemptions/${a.body.token}/cancel`).expect(200);
    expect(c.body.status).toBe('cancelled');
    await discountQr(p.agent, 1000).expect(201);
  });
  it('a reservation stops counting once the QR expires', async () => {
    const p = await playerWith(800);
    await discountQr(p.agent, 800).expect(201);
    expect((await discountQr(p.agent, 500).expect(409)).body.error.code).toBe('GP_NOT_ENOUGH');
    clockAt('10:05', 2000);
    await discountQr(p.agent, 800).expect(201);
  });
  it('stores the rate on the QR (rate_at_redeem) and expires_at = now + settings minutes', async () => {
    const p = await playerWith(900);
    const a = await discountQr(p.agent, 900).expect(201);
    const row = await one<any>(getPool(), 'SELECT * FROM redemptions WHERE token = ?', [a.body.token]);
    const rate = typeof row.rate_at_redeem === 'string' ? JSON.parse(row.rate_at_redeem) : row.rate_at_redeem;
    expect(rate).toEqual({ gp: 100, baht: 2, min_gp: 500, step_gp: 100, max_bill_pct: 50, gp_requested: 900 });
    expect(new Date(row.expires_at).getTime() - new Date(row.created_at).getTime()).toBe(5 * 60_000);
    expect(row.status).toBe('issued');
  });
  it('item: needs stock and enough GP', async () => {
    const p = await playerWith(1000);
    expect(
      (await p.agent.post('/api/redemptions').send({ kind: 'item', reward_id: 3 }).expect(409)).body.error.code,
    ).toBe('GP_NOT_ENOUGH');
    expect(
      (await p.agent.post('/api/redemptions').send({ kind: 'item', reward_id: 9999 }).expect(404)).body.error.code,
    ).toBe('REWARD_NOT_FOUND');
    await getPool().query('UPDATE rewards SET stock = 0 WHERE id = 2');
    expect(
      (await p.agent.post('/api/redemptions').send({ kind: 'item', reward_id: 2 }).expect(409)).body.error.code,
    ).toBe('REWARD_OUT_OF_STOCK');
    await getPool().query('UPDATE rewards SET stock = 5 WHERE id = 2');
    const a = await p.agent.post('/api/redemptions').send({ kind: 'item', reward_id: 2 }).expect(201);
    expect(a.body).toMatchObject({ kind: 'item', gp: 800, baht: null, reward: { id: 2 } });
  });
  it('GET /redemptions/:token is for the owner only', async () => {
    const p = await playerWith(500);
    const other = await playerWith(0);
    const a = await discountQr(p.agent, 500).expect(201);
    const s = await p.agent.get(`/api/redemptions/${a.body.token}`).expect(200);
    expect(s.body).toMatchObject({ status: 'issued', gp: 500, baht: 10, kind: 'discount', shop: null });
    expect((await other.agent.get(`/api/redemptions/${a.body.token}`).expect(404)).body.error.code).toBe(
      'REDEEM_NOT_FOUND',
    );
    await p.agent.get('/api/redemptions/nope').expect(404);
    clockAt('10:06');
    expect((await p.agent.get(`/api/redemptions/${a.body.token}`).expect(200)).body.status).toBe('expired');
  });
});

describe('shop session', () => {
  it('logs in shop staff, rejects wrong password / disabled account, me + logout', async () => {
    const bad = await request(app)
      .post('/api/shop/auth/login')
      .send({ username: 'test_shop_a', password: 'nope' })
      .expect(401);
    expect(bad.body.error.code).toBe('LOGIN_FAILED');
    await request(app).post('/api/shop/auth/login').send({ username: 'test_shop_off', password: PASSWORD }).expect(401);
    await request(app).post('/api/shop/auth/login').send({ username: 'test_nobody', password: PASSWORD }).expect(401);
    const agent = request.agent(app);
    const ok = await agent
      .post('/api/shop/auth/login')
      .send({ username: 'test_shop_a', password: PASSWORD })
      .expect(200);
    expect(String(ok.headers['set-cookie'])).toContain('bcq_shop=');
    expect(ok.body).toMatchObject({ username: 'test_shop_a', shop: { id: shopA, kind: 'drink' } });
    await agent.get('/api/shop/me').expect(200);
    await agent.post('/api/shop/auth/logout').expect(200);
    await agent.get('/api/shop/me').expect(401);
    // a player cookie is not a shop session
    const p = await playerWith(0);
    await p.agent.get('/api/shop/me').expect(401);
    await request(app).get('/api/shop/history').expect(401);
  });
});

describe('shop scan + confirm', () => {
  it('1,939 GP → 38 ฿ QR: deducts 1,900, 39 left, records shop/staff/bill, ledger sum = balance', async () => {
    const p = await playerWith(1939);
    const a = await discountQr(p.agent, 1900).expect(201);
    expect(a.body.baht).toBe(38);
    const v = await cashier.get(`/api/shop/redemptions/${a.body.token}`).expect(200);
    expect(v.body).toMatchObject({
      kind: 'discount',
      status: 'issued',
      nickname: p.me.nickname,
      gp: 1900,
      max_baht: 38,
      min_bill_for_full: 76,
      max_percent_of_bill: 50,
    });
    expect(v.body.seconds_left).toBeGreaterThanOrEqual(298);
    expect(v.body.seconds_left).toBeLessThanOrEqual(300);
    const c = await cashier
      .post(`/api/shop/redemptions/${a.body.token}/confirm`)
      .send({ bill_amount: 120 })
      .expect(200);
    expect(c.body).toMatchObject({
      status: 'redeemed',
      gp_used: 1900,
      gp_returned: 0,
      discount_baht: 38,
      bill_amount: 120,
      pay_amount: 82,
    });
    expect(await ledgerSum(p.me.id)).toBe(39);
    const led = await q<any>(
      getPool(),
      "SELECT delta, ref_type, ref_id FROM gp_ledger WHERE user_id = ? AND reason = 'redeem'",
      [p.me.id],
    );
    expect(led).toHaveLength(1);
    expect(led[0].delta).toBe(-1900);
    expect(led[0].ref_type).toBe('redemption');
    const row = await one<any>(getPool(), 'SELECT * FROM redemptions WHERE token = ?', [a.body.token]);
    expect(row).toMatchObject({ status: 'redeemed', gp_used: 1900, shop_id: shopA, bill_amount: 120 });
    expect(Number(row.discount_baht)).toBe(38);
    expect(row.shop_staff_id).toBeTruthy();
    expect(row.redeemed_at).toBeTruthy();
    // player side
    const s = await p.agent.get(`/api/redemptions/${a.body.token}`).expect(200);
    expect(s.body).toMatchObject({ status: 'redeemed', gp: 1900, baht: 38, bill_amount: 120, shop: { id: shopA } });
    const me = await p.agent.get('/api/rewards').expect(200);
    expect(me.body).toMatchObject({ gp_balance: 39, reserved: 0, available: 39 });
    expect(me.body.recent[0]).toMatchObject({ status: 'redeemed', gp: 1900, baht: 38, shop: { id: shopA } });
    const hist = await p.agent.get('/api/me/gp-ledger').expect(200);
    expect(hist.body.items[0]).toMatchObject({
      delta: -1900,
      reason: 'redeem',
      balance_after: 39,
      detail: { shop: { th: 'ทดสอบ ร้านกาแฟเรือนกระจก' } },
    });
  });

  it('QR is single use: second confirm → REDEEM_USED (any shop)', async () => {
    const p = await playerWith(1000);
    const a = await discountQr(p.agent, 500).expect(201);
    await cashier.post(`/api/shop/redemptions/${a.body.token}/confirm`).send({ bill_amount: 100 }).expect(200);
    expect(
      (await cashier.post(`/api/shop/redemptions/${a.body.token}/confirm`).send({ bill_amount: 100 }).expect(409)).body
        .error.code,
    ).toBe('REDEEM_USED');
    expect((await cashierB.get(`/api/shop/redemptions/${a.body.token}`).expect(409)).body.error.code).toBe(
      'REDEEM_USED',
    );
    expect(await ledgerSum(p.me.id)).toBe(500);
  });

  it('expires after 5 minutes → REDEEM_EXPIRED; the minute job marks it expired', async () => {
    const p = await playerWith(500);
    const a = await discountQr(p.agent, 500).expect(201);
    setBangkokTime('10:04');
    await cashier.get(`/api/shop/redemptions/${a.body.token}`).expect(200);
    clockAt('10:05', 2000);
    expect((await cashier.get(`/api/shop/redemptions/${a.body.token}`).expect(410)).body.error.code).toBe(
      'REDEEM_EXPIRED',
    );
    expect(
      (await cashier.post(`/api/shop/redemptions/${a.body.token}/confirm`).send({ bill_amount: 100 }).expect(410)).body
        .error.code,
    ).toBe('REDEEM_EXPIRED');
    expect(await expireRedemptionsJob()).toBeGreaterThanOrEqual(1);
    const row = await one<any>(getPool(), 'SELECT status FROM redemptions WHERE token = ?', [a.body.token]);
    expect(row.status).toBe('expired');
    expect(await ledgerSum(p.me.id)).toBe(500);
  });

  it('unknown / cancelled QRs', async () => {
    expect((await cashier.get(`/api/shop/redemptions/${redeemToken()}`).expect(404)).body.error.code).toBe(
      'REDEEM_NOT_FOUND',
    );
    expect((await cashier.get('/api/shop/redemptions/garbage').expect(404)).body.error.code).toBe('REDEEM_NOT_FOUND');
    const p = await playerWith(500);
    const a = await discountQr(p.agent, 500).expect(201);
    await p.agent.post(`/api/redemptions/${a.body.token}/cancel`).expect(200);
    expect((await cashier.get(`/api/shop/redemptions/${a.body.token}`).expect(409)).body.error.code).toBe(
      'REDEEM_CANCELLED',
    );
    expect((await p.agent.post(`/api/redemptions/${a.body.token}/cancel`).expect(409)).body.error.code).toBe(
      'REDEEM_CANCELLED',
    );
  });

  it('the hand-typed short code finds and confirms the QR', async () => {
    const p = await playerWith(500);
    const a = await discountQr(p.agent, 500).expect(201);
    const typed = `${a.body.short_code.slice(0, 4).toLowerCase()}-${a.body.short_code.slice(4)}`;
    const v = await cashier.get(`/api/shop/redemptions/${typed}`).expect(200);
    expect(v.body.token).toBe(a.body.token);
    await cashier.post(`/api/shop/redemptions/${a.body.short_code}/confirm`).send({ bill_amount: 50 }).expect(200);
    expect(await ledgerSum(p.me.id)).toBe(0);
  });

  it('discount over 50% of the bill is refused; a smaller discount uses only its GP', async () => {
    const p = await playerWith(1000);
    const a = await discountQr(p.agent, 1000).expect(201); // 20 ฿
    const over = await cashier
      .post(`/api/shop/redemptions/${a.body.token}/confirm`)
      .send({ bill_amount: 30 })
      .expect(400);
    expect(over.body.error.code).toBe('REDEEM_OVER_BILL');
    expect(over.body.error.details.max_baht).toBe(15);
    // bill missing
    expect(
      (await cashier.post(`/api/shop/redemptions/${a.body.token}/confirm`).send({}).expect(400)).body.error.code,
    ).toBe('VALIDATION');
    // more baht than the QR holds
    expect(
      (
        await cashier
          .post(`/api/shop/redemptions/${a.body.token}/confirm`)
          .send({ bill_amount: 100, discount_baht: 21 })
          .expect(400)
      ).body.error.code,
    ).toBe('REDEEM_BAHT_TOO_HIGH');
    // under the 500 GP minimum (9 ฿ = 450 GP)
    expect(
      (
        await cashier
          .post(`/api/shop/redemptions/${a.body.token}/confirm`)
          .send({ bill_amount: 18, discount_baht: 9 })
          .expect(400)
      ).body.error.code,
    ).toBe('REDEEM_MIN');
    // still over 50% with an explicit discount
    expect(
      (
        await cashier
          .post(`/api/shop/redemptions/${a.body.token}/confirm`)
          .send({ bill_amount: 29.5, discount_baht: 15 })
          .expect(400)
      ).body.error.code,
    ).toBe('REDEEM_OVER_BILL');
    // nothing happened so far
    expect(await ledgerSum(p.me.id)).toBe(1000);
    const ok = await cashier
      .post(`/api/shop/redemptions/${a.body.token}/confirm`)
      .send({ bill_amount: 30, discount_baht: 15 })
      .expect(200);
    expect(ok.body).toMatchObject({ gp_used: 750, gp_returned: 250, discount_baht: 15, pay_amount: 15 });
    expect(await ledgerSum(p.me.id)).toBe(250);
    // exactly 50% is allowed
    const p2 = await playerWith(500);
    const b = await discountQr(p2.agent, 500).expect(201);
    await cashier.post(`/api/shop/redemptions/${b.body.token}/confirm`).send({ bill_amount: 20 }).expect(200);
  });

  it('item: takes one from stock; out of stock at the counter is refused', async () => {
    await getPool().query('UPDATE rewards SET stock = 1 WHERE id = 4');
    const p = await playerWith(9000);
    const a = await p.agent.post('/api/redemptions').send({ kind: 'item', reward_id: 4 }).expect(201);
    const b = await p.agent.post('/api/redemptions').send({ kind: 'item', reward_id: 4 }).expect(201);
    const v = await cashier.get(`/api/shop/redemptions/${a.body.token}`).expect(200);
    expect(v.body).toMatchObject({ kind: 'item', gp: 1900, max_baht: null, reward: { id: 4, stock: 1 } });
    const c = await cashier.post(`/api/shop/redemptions/${a.body.token}/confirm`).send({}).expect(200);
    expect(c.body).toMatchObject({ kind: 'item', gp_used: 1900, discount_baht: null, reward: { id: 4 } });
    expect((await one<any>(getPool(), 'SELECT stock FROM rewards WHERE id = 4')).stock).toBe(0);
    expect(
      (await cashier.post(`/api/shop/redemptions/${b.body.token}/confirm`).send({}).expect(409)).body.error.code,
    ).toBe('REWARD_OUT_OF_STOCK');
    expect(await ledgerSum(p.me.id)).toBe(7100);
    // unlimited stock stays NULL
    const w = await p.agent.post('/api/redemptions').send({ kind: 'item', reward_id: 6 }).expect(201);
    await cashier.post(`/api/shop/redemptions/${w.body.token}/confirm`).send({}).expect(200);
    expect((await one<any>(getPool(), 'SELECT stock FROM rewards WHERE id = 6')).stock).toBeNull();
    expect(await ledgerSum(p.me.id)).toBe(3900);
  });

  it('concurrent confirms: only one succeeds, GP deducted once', async () => {
    const p = await playerWith(2000);
    const a = await discountQr(p.agent, 2000).expect(201);
    const results = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        (i % 2 ? cashierB : cashier).post(`/api/shop/redemptions/${a.body.token}/confirm`).send({ bill_amount: 500 }),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409).every((r) => r.body.error.code === 'REDEEM_USED')).toBe(true);
    expect(await ledgerSum(p.me.id)).toBe(0);
    const n = await one<any>(getPool(), "SELECT COUNT(*) AS n FROM gp_ledger WHERE user_id = ? AND reason = 'redeem'", [
      p.me.id,
    ]);
    expect(Number(n.n)).toBe(1);
  });

  it('GP spent elsewhere after the QR was made → GP_NOT_ENOUGH at the counter, nothing deducted', async () => {
    const p = await playerWith(600);
    const a = await discountQr(p.agent, 600).expect(201);
    await giveGp(p.me.id, -300, 'staff fix');
    expect(
      (await cashier.post(`/api/shop/redemptions/${a.body.token}/confirm`).send({ bill_amount: 100 }).expect(409)).body
        .error.code,
    ).toBe('GP_NOT_ENOUGH');
    expect(await ledgerSum(p.me.id)).toBe(300);
  });
});

describe('shop history + CSV', () => {
  it("lists only this shop's redemptions of the day with totals; CSV has a BOM and Thai headers", async () => {
    await resetPlayerData();
    const p = await playerWith(6000);
    const a = await discountQr(p.agent, 1500).expect(201);
    await cashier.post(`/api/shop/redemptions/${a.body.token}/confirm`).send({ bill_amount: 185 }).expect(200);
    const b = await p.agent.post('/api/redemptions').send({ kind: 'item', reward_id: 6 }).expect(201);
    await cashier.post(`/api/shop/redemptions/${b.body.token}/confirm`).send({}).expect(200);
    const c = await discountQr(p.agent, 500).expect(201);
    await cashierB.post(`/api/shop/redemptions/${c.body.token}/confirm`).send({ bill_amount: 40 }).expect(200);

    const h = await cashier.get('/api/shop/history').expect(200);
    expect(h.body.date).toBe(TEST_DAY);
    expect(h.body.shop.id).toBe(shopA);
    expect(h.body.rows).toHaveLength(2);
    expect(h.body.totals).toEqual({ count: 2, gp_used: 4700, discount_baht: 30, bill_amount: 185, items: 1 });
    expect(h.body.rows.find((r: any) => r.kind === 'discount')).toMatchObject({
      nickname: p.me.nickname,
      bill_amount: 185,
      gp_used: 1500,
      discount_baht: 30,
      staff_name: 'พนักงาน test_shop_a',
    });
    expect(h.body.rows.find((r: any) => r.kind === 'item').reward_name).toBeTruthy();
    const other = await cashier.get('/api/shop/history?date=2027-01-14').expect(200);
    expect(other.body.rows).toHaveLength(0);
    await cashier.get('/api/shop/history?date=15-01-2027').expect(400);
    expect((await cashierB.get('/api/shop/history').expect(200)).body.totals.count).toBe(1);

    const csv = await cashier
      .get(`/api/shop/history.csv?date=${TEST_DAY}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (d: Buffer) => chunks.push(d));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toContain(`shop-${shopA}-${TEST_DAY}.csv`);
    const buf = csv.body as Buffer;
    expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const lines = buf.toString('utf8').slice(1).trim().split('\r\n');
    expect(lines[0]).toContain('"ชื่อเล่นลูกค้า"');
    expect(lines[0]).toContain('"ส่วนลด (บาท)"');
    expect(lines).toHaveLength(4); // header + 2 rows + total
    expect(lines.some((l) => l.includes('"10:00"') && l.includes('"185"') && l.includes('"30"'))).toBe(true);
    expect(lines[3]).toContain('"รวม"');
  });
});

describe('realtime: RedeemQR hears the confirm', () => {
  let server: HttpServer;
  let port = 0;
  beforeAll(async () => {
    server = createServer(app);
    attachRealtime(server);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(async () => {
    await new Promise<void>((r) => server.close(() => r()));
  });

  it('pushes redemption:update to the owner only; watch returns the status; no cookie → refused', async () => {
    const p = await playerWith(500);
    const other = await playerWith(0);
    const a = await discountQr(p.agent, 500).expect(201);
    const url = `http://127.0.0.1:${port}${REDEMPTION_NAMESPACE}`;
    const opts = (id: number) => ({
      path: '/socket.io',
      transports: ['websocket'],
      extraHeaders: { cookie: `${COOKIE.player}=${sign({ aud: 'player', sub: id })}` },
      reconnection: false,
    });
    const mine = ioClient(url, opts(p.me.id));
    const theirs = ioClient(url, opts(other.me.id));
    const anon = ioClient(url, { path: '/socket.io', transports: ['websocket'], reconnection: false });
    try {
      await Promise.all(
        [mine, theirs].map(
          (s) => new Promise<void>((res, rej) => (s.on('connect', () => res()), s.on('connect_error', rej))),
        ),
      );
      const refused = await new Promise<string>((res) => anon.on('connect_error', (e) => res(e.message)));
      expect(refused).toBe('NO_SESSION');

      const watched: any = await mine.timeout(3000).emitWithAck(REDEMPTION_WATCH, { token: a.body.token });
      expect(watched.status).toBe('issued');
      const notMine: any = await theirs.timeout(3000).emitWithAck(REDEMPTION_WATCH, { token: a.body.token });
      expect(notMine.error).toBe('REDEEM_NOT_FOUND');

      let leaked = false;
      theirs.on(REDEMPTION_EVENT, () => (leaked = true));
      const got = new Promise<any>((res) => mine.on(REDEMPTION_EVENT, res));
      // the request clock does not matter for sockets; keep the test clock near real time
      setClockOffsetForTests(0);
      await cashier.post(`/api/shop/redemptions/${a.body.token}/confirm`).send({ bill_amount: 100 }).expect(200);
      const ev = await got;
      expect(ev).toMatchObject({
        token: a.body.token,
        status: 'redeemed',
        gp: 500,
        baht: 10,
        gp_balance: 0,
        shop: { id: shopA },
      });
      await new Promise((r) => setTimeout(r, 100));
      expect(leaked).toBe(false);
    } finally {
      mine.close();
      theirs.close();
      anon.close();
    }
  });
});
