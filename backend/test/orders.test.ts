// Phase 1 · orders + payment: prices from settings, webhook (mock + signed), mock checkout, fulfilment, invoice.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { config, loadConfig, setConfigForTests } from '../src/config';
import { closePool, getPool, one, q } from '../src/db';
import { signPayload } from '../src/lib/payment';
import { paymentCfg } from '../src/modules/admin-finance/service';
import { refundCandidates } from '../src/modules/admin-finance/refunds';
import { reloadSettings, settings } from '../src/settings';
import { buy, parkCloseIso, resetClock, resetPlayerData, setBangkokTime, signUp, TEST_DAY, webhook } from './helpers';

const app = createApp();

beforeAll(resetPlayerData);
beforeEach(() => setBangkokTime('10:00'));
afterEach(resetClock);
afterAll(() => closePool());

describe('POST /orders', () => {
  it('solo adult promptpay → pending order with settings price + QR text', async () => {
    const { agent } = await signUp(app);
    const r = await buy(agent, { kind: 'solo', mode: 'hard', method: 'promptpay', seats: 1 });
    expect(r.status).toBe(201);
    expect(r.body.order).toMatchObject({ kind: 'solo', mode: 'hard', seats: 1, price_each: 120, amount: 120, method: 'promptpay', status: 'pending', paid_at: null, group: null, run_id: null });
    expect(r.body.order.order_code).toMatch(/^BCQ-270115-[2-9A-HJ-NP-Z]{4}$/);
    expect(r.body.promptpay_qr).toBe(`http://localhost:5173/api/payments/mock/checkout/${r.body.order.order_code}`);
    expect(r.body.card_redirect_url).toBeUndefined();
    expect(r.body.mock_payment).toBe(true); // PAYMENT_PROVIDER=mock in tests: the Payment page shows the mock buttons
    // the QR lives as long as the expire job lets the pending order live (settings.payment.promptpay_qr_minutes)
    const minutes = paymentCfg(await settings()).promptpay_qr_minutes;
    expect(Date.parse(r.body.promptpay_expires_at) - Date.parse(r.body.order.created_at)).toBe(minutes * 60_000);
  });

  it('solo child price + card redirect; team price × seats', async () => {
    const kid = await signUp(app, { age_group: 'under15' });
    const r = await buy(kid.agent, { method: 'card' });
    expect(r.body.order).toMatchObject({ price_each: 80, amount: 80 });
    // same origin (a phone on the LAN must not be sent to PUBLIC_BASE_URL=localhost)
    expect(r.body.card_redirect_url).toBe(`/api/payments/mock/checkout/${r.body.order.order_code}`);
    const host = await signUp(app);
    const t = await buy(host.agent, { kind: 'team', seats: 4, group_name: 'ทีมเฟิน' });
    expect(t.body.order).toMatchObject({ price_each: 100, amount: 400, seats: 4 });
    const row = await one<any>(getPool(), 'SELECT age_price, invoice FROM orders WHERE id = ?', [t.body.order.id]);
    expect(row.age_price).toBe('group');
    expect(JSON.parse(typeof row.invoice === 'string' ? row.invoice : JSON.stringify(row.invoice))).toEqual({ group_name: 'ทีมเฟิน' });
  });

  it('seat ranges, invoice only for schools, group name checks', async () => {
    const { agent } = await signUp(app);
    const e = async (body: any) => (await buy(agent, body)).body.error.code;
    expect(await e({ kind: 'solo', seats: 2 })).toBe('SEATS_OUT_OF_RANGE');
    expect(await e({ kind: 'team', seats: 7, group_name: 'ทีม' })).toBe('SEATS_OUT_OF_RANGE');
    expect(await e({ kind: 'team', seats: 1, group_name: 'ทีม' })).toBe('SEATS_OUT_OF_RANGE');
    expect(await e({ kind: 'school', seats: 9, group_name: 'โรงเรียน' })).toBe('SEATS_OUT_OF_RANGE');
    expect(await e({ kind: 'team', seats: 3, method: 'invoice', group_name: 'ทีม', invoice: { org: 'a', tax_id: '1', email: 'a@b.co' } })).toBe('METHOD_NOT_ALLOWED');
    expect(await e({ kind: 'school', seats: 20, method: 'invoice', group_name: 'โรงเรียน' })).toBe('VALIDATION');
    expect(await e({ kind: 'team', seats: 3 })).toBe('VALIDATION');
    expect(await e({ kind: 'team', seats: 3, group_name: 'ทีม fuck' })).toBe('NICKNAME_NOT_ALLOWED');
    expect(await e({ kind: 'solo', mode: 'expert' })).toBe('VALIDATION');
  });

  it('needs a session', async () => {
    expect((await request(app).post('/api/orders').send({ kind: 'solo', mode: 'easy', seats: 1, method: 'card' }).expect(401)).body.error.code).toBe('NO_SESSION');
  });

  it('PARK_CLOSED after park close (Bangkok)', async () => {
    const { agent } = await signUp(app);
    setBangkokTime('16:31');
    const r = await buy(agent, {});
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe('PARK_CLOSED');
  });
});

describe('payment → fulfilment', () => {
  it('solo promptpay → webhook paid → run active until park close; second webhook is a no-op', async () => {
    const { agent, me } = await signUp(app);
    const o = (await buy(agent, { mode: 'easy' })).body.order;
    const w = await webhook(app, o.order_code, 'paid', { gateway_ref: 'gw-1' }).expect(200);
    expect(w.body).toMatchObject({ ok: true, status: 'paid', changed: true });
    const v = (await agent.get(`/api/orders/${o.id}`).expect(200)).body;
    expect(v.status).toBe('paid');
    expect(v.paid_at).not.toBeNull();
    expect(v.run_id).toBeGreaterThan(0);
    const cur = (await agent.get('/api/me/run/current').expect(200)).body;
    expect(cur.run).toMatchObject({ id: v.run_id, mode: 'easy', status: 'active', play_date: TEST_DAY, valid_until: parkCloseIso(), group_id: null, stations_done: 0, stations_total: 10, run_score: 0 });
    expect(cur.gp_balance).toBe(0);
    const run = await one<any>(getPool(), 'SELECT season_id, order_id, user_id FROM runs WHERE id = ?', [v.run_id]);
    expect(run).toMatchObject({ season_id: 1, order_id: o.id, user_id: me.id });

    const again = await webhook(app, o.order_code, 'paid').expect(200);
    expect(again.body.changed).toBe(false);
    expect(await q(getPool(), 'SELECT id FROM runs WHERE order_id = ?', [o.id])).toHaveLength(1);
    // a late "failed" does not undo a payment
    await webhook(app, o.order_code, 'failed').expect(200);
    expect((await agent.get(`/api/orders/${o.id}`)).body.status).toBe('paid');
    expect(await q(getPool(), 'SELECT id FROM payment_events WHERE order_id = ?', [o.id])).toHaveLength(3);
    const ev = await one<any>(getPool(), 'SELECT gateway_ref FROM orders WHERE id = ?', [o.id]);
    expect(ev.gateway_ref).toBe('gw-1');

    // one usable run at a time
    const second = await buy(agent, {});
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('RUN_ALREADY_ACTIVE');
  });

  it('payment failed → order failed, no run', async () => {
    const { agent } = await signUp(app);
    const o = (await buy(agent, {})).body.order;
    await webhook(app, o.order_code, 'failed').expect(200);
    const v = (await agent.get(`/api/orders/${o.id}`).expect(200)).body;
    expect(v).toMatchObject({ status: 'failed', run_id: null, paid_at: null });
    expect((await agent.get('/api/me/run/current').expect(200)).body.run).toBeNull();
    // a new order can be made after a failure
    expect((await buy(agent, {})).status).toBe(201);
  });

  it('a late payment of a failed order while the player already plays another run: the played run stays the current one, the late order waits for a refund', async () => {
    const { agent, me } = await signUp(app);
    const first = (await buy(agent, {})).body.order;
    await webhook(app, first.order_code, 'failed').expect(200);
    const second = (await buy(agent, {})).body.order;
    await webhook(app, second.order_code, 'paid').expect(200);
    const runA = (await agent.get(`/api/orders/${second.id}`).expect(200)).body.run_id;
    await getPool().query('INSERT INTO checkins (user_id, run_id, station_id, token, expires_at, first_of_run, created_at) VALUES (?, ?, 1, ?, NOW(3), 1, NOW(3))', [
      me.id,
      runA,
      `dup${Date.now()}`.padEnd(43, 'x'),
    ]);

    await webhook(app, first.order_code, 'paid').expect(200);
    expect((await agent.get('/api/me/run/current').expect(200)).body.run.id).toBe(runA);
    const todo = await refundCandidates(getPool(), await settings());
    expect(todo.find((c) => c.order.id === first.id)).toMatchObject({ why: 'duplicate' });
    expect(todo.find((c) => c.order.id === second.id)).toBeUndefined();
  });

  it('two pending orders both paid before any play: the first run is the current one, the second order waits for a refund', async () => {
    const { agent } = await signUp(app);
    const o1 = (await buy(agent, {})).body.order;
    const o2 = (await buy(agent, {})).body.order;
    await webhook(app, o1.order_code, 'paid').expect(200);
    await webhook(app, o2.order_code, 'paid').expect(200);
    const run1 = (await agent.get(`/api/orders/${o1.id}`).expect(200)).body.run_id;
    expect((await agent.get('/api/me/run/current').expect(200)).body.run.id).toBe(run1);
    const todo = await refundCandidates(getPool(), await settings());
    expect(todo.find((c) => c.order.id === o2.id)).toMatchObject({ why: 'duplicate' });
  });

  it('webhook: unknown order → 404 (event still stored); amount mismatch → 400', async () => {
    await webhook(app, 'BCQ-000000-XXXX', 'paid').expect(404);
    const e = await one<any>(getPool(), "SELECT order_id, event_type FROM payment_events ORDER BY id DESC LIMIT 1");
    expect(e).toMatchObject({ order_id: null, event_type: 'paid' });
    const { agent } = await signUp(app);
    const o = (await buy(agent, {})).body.order;
    const r = await webhook(app, o.order_code, 'paid', { amount: 1 }).expect(400);
    expect(r.body.error.code).toBe('AMOUNT_MISMATCH');
    expect((await agent.get(`/api/orders/${o.id}`)).body.status).toBe('pending');
    // missing provider:'mock' → not accepted unsigned
    await request(app).post('/api/webhooks/payment').send({ order_code: o.order_code, status: 'paid' }).expect(401);
  });

  it('GET /orders/:id of another player → 404 ORDER_NOT_FOUND', async () => {
    const a = await signUp(app);
    const b = await signUp(app);
    const o = (await buy(a.agent, {})).body.order;
    expect((await b.agent.get(`/api/orders/${o.id}`).expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
    expect((await a.agent.get('/api/orders/999999').expect(404)).body.error.code).toBe('ORDER_NOT_FOUND');
  });

  it('team paid → group with join code, host member with run, expires at park close', async () => {
    const { agent, me } = await signUp(app);
    const o = (await buy(agent, { kind: 'team', seats: 4, group_name: 'ทีมกล้วยไม้', mode: 'hard' })).body.order;
    await webhook(app, o.order_code, 'paid').expect(200);
    const v = (await agent.get(`/api/orders/${o.id}`).expect(200)).body;
    expect(v.group).toMatchObject({ name: 'ทีมกล้วยไม้', expires_at: parkCloseIso() });
    expect(v.group.join_code).toMatch(/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/);
    const m = await one<any>(getPool(), 'SELECT * FROM group_members WHERE group_id = ?', [v.group.id]);
    expect(m).toMatchObject({ user_id: me.id, run_id: v.run_id, is_host: 1, plays: 1 });
    const run = (await agent.get('/api/me/run/current')).body.run;
    expect(run).toMatchObject({ group_id: v.group.id, mode: 'hard' });
  });

  it('school invoice → invoiced at once, code usable, due date in 7 days', async () => {
    const { agent, me } = await signUp(app);
    const r = await buy(agent, {
      kind: 'school',
      seats: 30,
      method: 'invoice',
      group_name: 'โรงเรียนบ้านแม่ริม',
      invoice: { org: 'โรงเรียนบ้านแม่ริม', tax_id: '0994000000000', email: 'school@example.com' },
    });
    expect(r.status).toBe(201);
    expect(r.body.order).toMatchObject({ status: 'invoiced', price_each: 60, amount: 1800, paid_at: null });
    expect(r.body.order.group.join_code).toHaveLength(6);
    expect(r.body.order.run_id).toBeGreaterThan(0);
    expect(r.body.promptpay_qr).toBeUndefined();
    expect(r.body.promptpay_expires_at).toBeUndefined();
    const row = await one<any>(getPool(), 'SELECT invoice FROM orders WHERE id = ?', [r.body.order.id]);
    const inv = typeof row.invoice === 'string' ? JSON.parse(row.invoice) : row.invoice;
    expect(inv).toMatchObject({ group_name: 'โรงเรียนบ้านแม่ริม', org: 'โรงเรียนบ้านแม่ริม', tax_id: '0994000000000', email: 'school@example.com', due_date: '2027-01-22' });
    const g = await one<any>(getPool(), 'SELECT school_name, owner_user_id FROM player_groups WHERE id = ?', [r.body.order.group.id]);
    expect(g).toMatchObject({ school_name: 'โรงเรียนบ้านแม่ริม', owner_user_id: me.id });
    const code = await request(app).get(`/api/groups/by-code/${r.body.order.group.join_code.toLowerCase()}`).expect(200);
    expect(code.body).toMatchObject({ kind: 'school', seats: 30, seats_used: 1 });
    // a webhook cannot turn an invoice into something else
    expect((await webhook(app, r.body.order.order_code, 'paid').expect(200)).body.changed).toBe(false);
  });
});

describe('park open 24 hours (settings.park_hours.always_open, migration 008)', () => {
  const setAlwaysOpen = async (on: boolean) => {
    await getPool().query(
      "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.always_open', JSON_EXTRACT(?, '$')) WHERE setting_key = 'park_hours'",
      [on ? 'true' : 'false'],
    );
    await reloadSettings();
  };
  beforeAll(() => setAlwaysOpen(true));
  afterAll(() => setAlwaysOpen(false)); // test/setup.ts runs the rest of the suite with the hours on

  it('no PARK_CLOSED after the old close time or late at night; the run lasts until midnight Bangkok', async () => {
    const midnight = '2027-01-15T17:00:00.000Z'; // 2027-01-16 00:00 Bangkok, the end of TEST_DAY
    for (const time of ['16:31', '23:50', '06:00']) {
      setBangkokTime(time);
      const { agent } = await signUp(app);
      const r = await buy(agent, { mode: 'easy' });
      expect(r.status, `${time}: ${JSON.stringify(r.body)}`).toBe(201);
      await webhook(app, r.body.order.order_code, 'paid').expect(200);
      const cur = (await agent.get('/api/me/run/current').expect(200)).body;
      expect(cur.run).toMatchObject({ status: 'active', play_date: TEST_DAY, valid_until: midnight });
    }
  });

  it('public settings tell the web app the park is open 24 hours', async () => {
    const r = await request(app).get('/api/settings/public').expect(200);
    expect(r.body.park_hours).toMatchObject({ always_open: true, open: '08:30', close: '16:30' });
  });
});

describe('mock checkout page', () => {
  it('GET shows the page; POST paid → 303 to /start/pay/success and the order is paid', async () => {
    const { agent } = await signUp(app);
    const o = (await buy(agent, { method: 'card' })).body.order;
    const page = await request(app).get(`/api/payments/mock/checkout/${o.order_code}`).expect(200);
    expect(page.headers['content-type']).toMatch(/html/);
    expect(page.text).toContain('จ่ายสำเร็จ');
    expect(page.text).toContain('จ่ายไม่สำเร็จ');
    const r = await request(app).post(`/api/payments/mock/checkout/${o.order_code}`).type('form').send({ result: 'paid' }).expect(303);
    expect(r.headers.location).toBe(`/start/pay/success?order=${o.id}`);
    expect((await agent.get(`/api/orders/${o.id}`)).body.status).toBe('paid');
  });

  it('POST failed → 303 to /start/pay/failed', async () => {
    const { agent } = await signUp(app);
    const o = (await buy(agent, {})).body.order;
    const r = await request(app).post(`/api/payments/mock/checkout/${o.order_code}`).type('form').send({ result: 'failed' }).expect(303);
    expect(r.headers.location).toBe(`/start/pay/failed?order=${o.id}`);
    expect((await agent.get(`/api/orders/${o.id}`)).body.status).toBe('failed');
  });

  it('JSON POST (the Payment page buttons) answers with the new status instead of a redirect', async () => {
    const { agent } = await signUp(app);
    const o = (await buy(agent, {})).body.order;
    const r = await request(app).post(`/api/payments/mock/checkout/${o.order_code}`).send({ result: 'paid' }).expect(200);
    expect(r.body).toEqual({ order_id: o.id, status: 'paid' });
    expect((await agent.get(`/api/orders/${o.id}`)).body.status).toBe('paid');
    const o2 = (await buy((await signUp(app)).agent, {})).body.order;
    expect((await request(app).post(`/api/payments/mock/checkout/${o2.order_code}`).send({ result: 'failed' }).expect(200)).body.status).toBe('failed');
  });

  it('unknown order → 404', async () => {
    await request(app).get('/api/payments/mock/checkout/BCQ-NOPE').expect(404);
  });
});

describe('signed webhook (PAYMENT_PROVIDER=http)', () => {
  const original = config();
  afterEach(() => setConfigForTests(original));

  it('accepts a valid x-bcq-signature, rejects a bad one, ignores unsigned mock bodies', async () => {
    const { agent } = await signUp(app);
    const o = (await buy(agent, {})).body.order;
    setConfigForTests({ ...loadConfig(process.env), PAYMENT_PROVIDER: 'http', PAYMENT_WEBHOOK_SECRET: 'whsec-test' });
    const body = JSON.stringify({ order_code: o.order_code, status: 'paid', gateway_ref: 'ch_1', amount: o.amount });
    await request(app).post('/api/webhooks/payment').set('Content-Type', 'application/json').set('x-bcq-signature', 'deadbeef').send(body).expect(401);
    await request(app).post('/api/webhooks/payment').send({ provider: 'mock', order_code: o.order_code, status: 'paid' }).expect(401);
    expect((await agent.get(`/api/orders/${o.id}`)).body.status).toBe('pending');
    const ok = await request(app)
      .post('/api/webhooks/payment')
      .set('Content-Type', 'application/json')
      .set('x-bcq-signature', signPayload('whsec-test', body))
      .send(body)
      .expect(200);
    expect(ok.body.status).toBe('paid');
    const types = (await q<any>(getPool(), 'SELECT event_type FROM payment_events WHERE order_id = ? ORDER BY id', [o.id])).map((r) => r.event_type);
    expect(types).toEqual(['rejected_signature', 'rejected_signature', 'paid']);
    // the mock checkout page only exists with the mock provider
    await request(app).get(`/api/payments/mock/checkout/${o.order_code}`).expect(404);
  });
});

describe("free play (settings.payment.free_play, migration 015)", () => {
  const setFreePlay = async (on: boolean) => {
    await getPool().query(
      "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.free_play', JSON_EXTRACT(?, '$')) WHERE setting_key = 'payment'",
      [on ? "true" : "false"],
    );
    await reloadSettings();
  };
  afterEach(() => setFreePlay(false));

  it("on: a free solo order is paid at once with amount 0 and its run exists", async () => {
    await setFreePlay(true);
    const { agent } = await signUp(app);
    const r = await buy(agent, { method: "free", mode: "easy" });
    expect(r.status).toBe(201);
    expect(r.body.order).toMatchObject({ kind: "solo", mode: "easy", seats: 1, price_each: 0, amount: 0, method: "free", status: "paid" });
    expect(r.body.order.paid_at).not.toBeNull();
    expect(r.body.order.run_id).toEqual(expect.any(Number));
    expect(r.body.promptpay_qr).toBeUndefined();
    const cur = (await agent.get("/api/me/run/current").expect(200)).body;
    expect(cur.run).toMatchObject({ id: r.body.order.run_id, status: "active", mode: "easy" });
    const row = await one<{ method: string; amount: string | number }>(getPool(), "SELECT method, amount FROM orders WHERE id = ?", [r.body.order.id]);
    expect(row?.method).toBe("free");
    expect(Number(row?.amount)).toBe(0);
  });

  it("on: a free team order gets its group code like a paid one", async () => {
    await setFreePlay(true);
    const { agent } = await signUp(app);
    const r = await buy(agent, { method: "free", kind: "team", seats: 3, group_name: "ทีมฟรี" });
    expect(r.status).toBe(201);
    expect(r.body.order).toMatchObject({ kind: "team", seats: 3, amount: 0, status: "paid" });
    expect(r.body.order.group).toMatchObject({ name: "ทีมฟรี", join_code: expect.stringMatching(/^[2-9A-HJ-NP-Z]{6}$/) });
  });

  it("on: PromptPay, card and invoice are refused with PAYMENT_OFF and no order is made", async () => {
    await setFreePlay(true);
    const { agent, me } = await signUp(app);
    for (const body of [
      { method: "promptpay" },
      { method: "card" },
      { method: "invoice", kind: "school", seats: 20, group_name: "โรงเรียน", invoice: { org: "a", tax_id: "1", email: "a@b.co" } },
    ]) {
      const r = await buy(agent, body);
      expect(r.status, JSON.stringify(body)).toBe(409);
      expect(r.body.error.code).toBe("PAYMENT_OFF");
    }
    const n = await one<{ n: number }>(getPool(), "SELECT COUNT(*) AS n FROM orders WHERE buyer_user_id = ?", [me.id]);
    expect(Number(n?.n)).toBe(0);
  });

  it("off: method free is refused", async () => {
    await setFreePlay(false);
    const { agent } = await signUp(app);
    const r = await buy(agent, { method: "free" });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe("METHOD_NOT_ALLOWED");
  });

  it("public settings tell the web app whether play is free", async () => {
    await setFreePlay(true);
    expect((await request(app).get("/api/settings/public").expect(200)).body.free_play).toBe(true);
    await setFreePlay(false);
    expect((await request(app).get("/api/settings/public").expect(200)).body.free_play).toBe(false);
  });
});
