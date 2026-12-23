// Phase 6 · AdminDashboard / AdminFinance / AdminSettings (08, 04 §5 §7, 07 admin) + stale pending orders job +
// the qr-print audit (printing, not viewing).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { zonedDate } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, getPool, json, one, q } from '../src/db';
import { expireOrdersJob } from '../src/jobs/expire-orders';
import { listJobs } from '../src/jobs';
import { AppError } from '../src/lib/errors';
import { addGp } from '../src/lib/ledger';
import { paymentProvider } from '../src/lib/payment';
import { now, setClockOffsetForTests } from '../src/lib/time';
import { reloadSettings, settings } from '../src/settings';
import { shapeIssues, validateSetting } from '../src/modules/admin-finance/settings';
import { phoneTail } from '../src/modules/admin-finance/service';
import {
  buy,
  buyGroup,
  checkinToken,
  insertPlay,
  ledgerSum,
  paidSolo,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
  signUp,
  staffAgent,
  TEST_DAY,
  webhook,
  type Agent,
} from './helpers';

const app = createApp();
let admin: Agent;
let staff: Agent;
let adminId = 0;
let settingsBackup: { setting_key: string; setting_value: unknown }[] = [];

const auditRows = (action: string) =>
  q<{ actor_type: string; actor_id: number | null; target: string; payload: unknown }>(
    getPool(),
    'SELECT actor_type, actor_id, target, payload FROM audit_log WHERE action = ? ORDER BY id',
    [action],
  );

beforeAll(async () => {
  await resetPlayerData();
  await getPool().query('TRUNCATE TABLE order_refunds');
  await resetStaffData();
  settingsBackup = await q(getPool(), 'SELECT setting_key, setting_value FROM settings');
  admin = await staffAgent(app, 'test_fin_admin', 'admin');
  staff = await staffAgent(app, 'test_fin_staff', 'staff');
  adminId = Number((await admin.get('/api/admin/me').expect(200)).body.id);
});
beforeEach(() => setBangkokTime('10:00'));
afterEach(() => {
  resetClock();
  vi.restoreAllMocks();
});
afterAll(async () => {
  for (const r of settingsBackup) {
    await getPool().query('UPDATE settings SET setting_value = ? WHERE setting_key = ?', [
      JSON.stringify(json(r.setting_value, null)),
      r.setting_key,
    ]);
  }
  await getPool().query('TRUNCATE TABLE settings_history');
  await reloadSettings();
  await resetPlayerData();
  await getPool().query('TRUNCATE TABLE order_refunds');
  await resetStaffData();
  await closePool();
});

const orderOf = (id: number) => one<any>(getPool(), 'SELECT * FROM orders WHERE id = ?', [id]);

describe('roles', () => {
  it('no session → 401; staff sees the dashboard without money, never finance', async () => {
    for (const p of [
      '/api/admin/dashboard',
      '/api/admin/orders',
      '/api/admin/settings',
      '/api/admin/finance/summary',
      '/api/admin/players?q=08',
    ]) {
      await request(app).get(p).expect(401);
    }
    const d = (await staff.get('/api/admin/dashboard').expect(200)).body;
    expect(Object.keys(d).sort()).toEqual(['alerts', 'busy_players', 'date', 'discounts', 'generated_at', 'today']);
    expect(JSON.stringify(d)).not.toMatch(/sales|refund|orders/);
    for (const p of [
      '/api/admin/orders',
      '/api/admin/orders/1',
      '/api/admin/finance/summary',
      '/api/admin/refunds',
      '/api/admin/export/orders.csv',
    ]) {
      expect((await staff.get(p).expect(403)).body.error.code).toBe('ADMIN_ONLY');
    }
    await staff.post('/api/admin/orders/1/refund').send({ kind: 'full', reason: 'ทดสอบ' }).expect(403);
    await staff
      .put('/api/admin/settings')
      .send({ changes: { prices: {} } })
      .expect(403);
  });
});

describe('dashboard + summary', () => {
  it('players and sales of today; pending orders never count as sales', async () => {
    await resetPlayerData();
    const solo = await paidSolo(app); // 120
    const host = await signUp(app);
    await buyGroup(app, host.agent, 'team', 3); // 300
    const pend = await signUp(app);
    expect((await buy(pend.agent, {})).status).toBe(201); // pending PromptPay
    await checkinToken(solo.agent, 3);

    const d = (await admin.get('/api/admin/dashboard').expect(200)).body;
    expect(d.date).toBe(TEST_DAY);
    expect(d.today).toMatchObject({ players: 2, playing: 2, completed: 0 });
    expect(d.alerts.crowded).toEqual([]);
    expect(d.busy_players).toBe(25);

    const sum = (await admin.get('/api/admin/finance/summary').expect(200)).body;
    expect(sum).toMatchObject({
      from: TEST_DAY,
      to: TEST_DAY,
      sales: { amount: 420, orders: 2, seats: 4 },
      refunds: { count: 0, amount: 0 },
    });
    expect(sum.awaiting).toMatchObject({ count: 1, amount: 120, methods: ['promptpay'] });

    const list = (await admin.get('/api/admin/orders').expect(200)).body;
    expect(list.total).toBe(3);
    expect(list.rows[0].status).toBe('pending');
    expect((await admin.get('/api/admin/orders?status=paid').expect(200)).body.total).toBe(2);
    const team = list.rows.find((r: any) => r.kind === 'team');
    expect(team).toMatchObject({ seats: 3, refundable_seats: 2, can_refund_full: true });
    const soloRow = list.rows.find((r: any) => r.kind === 'solo' && r.status === 'paid');
    expect(soloRow).toMatchObject({ can_refund_full: false, refundable_seats: 0 });
    expect(soloRow.buyer.phone_masked).toMatch(/^0\dx-xxx-\d{4}$/);
    expect(JSON.stringify(list)).not.toContain(solo.phone);
    // search by the masked phone as staff read it, and by order code
    expect(
      (
        await admin.get(`/api/admin/orders?q=${encodeURIComponent(`08X-XXX-${solo.phone.slice(-4)}`)}`).expect(200)
      ).body.rows.map((r: any) => r.id),
    ).toContain(soloRow.id);
    expect((await admin.get(`/api/admin/orders?q=${soloRow.order_code}`).expect(200)).body.total).toBe(1);
    // ranges
    expect((await admin.get('/api/admin/orders?from=2027-01-16&to=2027-01-15').expect(400)).body.error.code).toBe(
      'RANGE_INVALID',
    );
    expect(
      (await admin.get('/api/admin/finance/summary?from=2026-01-01&to=2027-01-15').expect(400)).body.error.code,
    ).toBe('RANGE_TOO_LONG');
    expect(
      (await admin.get('/api/admin/finance/summary?from=2027-01-14&to=2027-01-14').expect(200)).body.sales.amount,
    ).toBe(0);
  });
});

describe('refunds', () => {
  it('full refund before the first check-in: order + run refunded, group closed, provider called, audited', async () => {
    await resetPlayerData();
    const host = await signUp(app);
    const v = await buyGroup(app, host.agent, 'team', 2);
    const spy = vi.spyOn(paymentProvider(), 'refund');
    await admin.post(`/api/admin/orders/${v.id}/refund`).send({ kind: 'full' }).expect(400); // reason required
    const r = await admin
      .post(`/api/admin/orders/${v.id}/refund`)
      .send({ kind: 'full', reason: 'ลูกค้าขอยกเลิก' })
      .expect(200);
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ amount: 200, orderCode: expect.any(String) }));
    expect(r.body.refund).toMatchObject({
      kind: 'full',
      seats: 2,
      amount: 200,
      reason: 'ลูกค้าขอยกเลิก',
      provider: 'mock',
      gp_reversed: 0,
    });
    expect(r.body.refund.refund_ref).toMatch(/^mock-refund-/);
    expect(r.body.order).toMatchObject({ status: 'refunded', refunded_amount: 200, can_refund_full: false });
    expect(r.body.order.runs.every((x: any) => x.status === 'refunded')).toBe(true);
    const g = await one<any>(getPool(), 'SELECT expires_at FROM player_groups WHERE order_id = ?', [v.id]);
    expect(new Date(g.expires_at).getTime()).toBeLessThanOrEqual(now().getTime());
    expect((await auditRows('order_refund')).at(-1)).toMatchObject({ actor_id: adminId, target: `order:${v.id}` });
    const ev = await q<any>(getPool(), "SELECT * FROM payment_events WHERE order_id = ? AND event_type = 'refund'", [
      v.id,
    ]);
    expect(ev).toHaveLength(1);
    // twice → 409
    expect(
      (await admin.post(`/api/admin/orders/${v.id}/refund`).send({ kind: 'full', reason: 'ซ้ำ' }).expect(409)).body.error
        .code,
    ).toBe('NOT_REFUNDABLE');
    // the player has no run any more
    expect((await host.agent.get('/api/me/run/current').expect(200)).body.run).toBeNull();
    // dashboard: refunded runs leave the player count; the refund shows in the summary of the day
    const d = (await admin.get('/api/admin/dashboard').expect(200)).body;
    expect(d.today.players).toBe(0);
    const sum = (await admin.get('/api/admin/finance/summary').expect(200)).body;
    expect(sum.sales.amount).toBe(200);
    expect(sum.refunds).toEqual({ count: 1, amount: 200 });
    expect((await admin.get('/api/admin/refunds').expect(200)).body.rows).toHaveLength(1);
  });

  it('after a check-in: full only with outage, and the run GP goes back to 0 (ledger staff_adjust, same transaction)', async () => {
    await resetPlayerData();
    const p = await paidSolo(app);
    const order = (await admin.get('/api/admin/orders').expect(200)).body.rows[0];
    await checkinToken(p.agent, 1);
    const earned = await ledgerSum(p.me.id);
    expect(earned).toBeGreaterThan(0);
    const no = await admin
      .post(`/api/admin/orders/${order.id}/refund`)
      .send({ kind: 'full', reason: 'ลูกค้าขอคืน' })
      .expect(409);
    expect(no.body.error.code).toBe('ALREADY_CHECKED_IN');
    const ok = await admin
      .post(`/api/admin/orders/${order.id}/refund`)
      .send({ kind: 'full', reason: 'ระบบล่มทั้งวัน', outage: true })
      .expect(200);
    expect(ok.body.refund).toMatchObject({ outage: true, gp_reversed: -earned });
    expect(await ledgerSum(p.me.id)).toBe(0);
    const rows = await q<any>(getPool(), "SELECT * FROM gp_ledger WHERE user_id = ? AND reason = 'staff_adjust'", [
      p.me.id,
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ delta: -earned, ref_type: 'refund', ref_id: ok.body.refund.id, staff_id: adminId });
  });

  it('a refund after a play was voided takes back only the GP the run still holds, not the voided play again', async () => {
    await resetPlayerData();
    const p = await paidSolo(app);
    const order = (await admin.get('/api/admin/orders').expect(200)).body.rows[0];
    await checkinToken(p.agent, 1);
    const checkinGp = await ledgerSum(p.me.id);
    const playId = await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 1 });
    await getPool().query(
      "INSERT INTO gp_ledger (user_id, delta, reason, ref_type, ref_id) VALUES (?, 300, 'play', 'play', ?)",
      [p.me.id, playId],
    );
    await getPool().query(
      "INSERT INTO gp_ledger (user_id, delta, reason, ref_type, ref_id) VALUES (?, -300, 'staff_adjust', 'play_void', ?)",
      [p.me.id, playId],
    );
    await getPool().query("INSERT INTO gp_ledger (user_id, delta, reason) VALUES (?, 500, 'duel')", [p.me.id]);
    const ok = await admin
      .post(`/api/admin/orders/${order.id}/refund`)
      .send({ kind: 'full', reason: 'ระบบล่ม', outage: true })
      .expect(200);
    expect(ok.body.refund.gp_reversed).toBe(-checkinGp);
    expect(await ledgerSum(p.me.id)).toBe(500);
  });

  it('voiding a play of a refunded run takes no GP back: the refund already did', async () => {
    await resetPlayerData();
    const p = await paidSolo(app);
    const order = (await admin.get('/api/admin/orders').expect(200)).body.rows[0];
    await checkinToken(p.agent, 1);
    const playId = await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 1, reviewStatus: 'pending' });
    await getPool().query('UPDATE plays SET gp_awarded = 300 WHERE id = ?', [playId]);
    await getPool().query(
      "INSERT INTO gp_ledger (user_id, delta, reason, ref_type, ref_id) VALUES (?, 300, 'play', 'play', ?)",
      [p.me.id, playId],
    );
    await admin
      .post(`/api/admin/orders/${order.id}/refund`)
      .send({ kind: 'full', reason: 'ระบบล่ม', outage: true })
      .expect(200);
    await getPool().query("INSERT INTO gp_ledger (user_id, delta, reason) VALUES (?, 500, 'duel')", [p.me.id]);
    const v = (await admin.post(`/api/admin/review/plays/${playId}`).send({ decision: 'void' }).expect(200)).body;
    expect(v.gp_reversed).toBe(0);
    expect(await ledgerSum(p.me.id)).toBe(500);
  });

  it('GP already spent is not taken below 0', async () => {
    await resetPlayerData();
    const p = await paidSolo(app);
    const order = (await admin.get('/api/admin/orders').expect(200)).body.rows[0];
    await checkinToken(p.agent, 2);
    const earned = await ledgerSum(p.me.id);
    await getPool().query("INSERT INTO gp_ledger (user_id, delta, reason) VALUES (?, ?, 'redeem')", [
      p.me.id,
      -(earned - 5),
    ]);
    const ok = await admin
      .post(`/api/admin/orders/${order.id}/refund`)
      .send({ kind: 'full', reason: 'ระบบล่ม', outage: true })
      .expect(200);
    expect(ok.body.refund.gp_reversed).toBe(-5);
    expect(await ledgerSum(p.me.id)).toBe(0);
  });

  it('partial by unused seats: amount = seats × price, group shrinks, status partially_refunded; limits', async () => {
    await resetPlayerData();
    const host = await signUp(app);
    const v = await buyGroup(app, host.agent, 'team', 4); // host = 1 member, 3 unused
    await checkinToken(host.agent, 1); // a check-in does not block refunding unused seats
    const r = await admin
      .post(`/api/admin/orders/${v.id}/refund`)
      .send({ kind: 'seats', seats: 2, reason: 'มาไม่ครบ 2 คน' })
      .expect(200);
    expect(r.body.refund).toMatchObject({ kind: 'seats', seats: 2, amount: 200, gp_reversed: 0 });
    expect(r.body.order).toMatchObject({ status: 'partially_refunded', refunded_amount: 200, refundable_seats: 1 });
    expect(r.body.order.group).toMatchObject({ seats: 2, members: 1 });
    expect(r.body.order.runs[0].status).not.toBe('refunded');
    const more = await admin
      .post(`/api/admin/orders/${v.id}/refund`)
      .send({ kind: 'seats', seats: 2, reason: 'เกิน' })
      .expect(409);
    expect(more.body.error).toMatchObject({ code: 'SEATS_OUT_OF_RANGE', details: { unused: 1 } });
    await admin.post(`/api/admin/orders/${v.id}/refund`).send({ kind: 'seats', reason: 'ไม่มีจำนวน' }).expect(400);
    await admin
      .post(`/api/admin/orders/${v.id}/refund`)
      .send({ kind: 'seats', seats: 1, reason: 'อีก 1 คน' })
      .expect(200);
    expect(
      (
        await admin
          .post(`/api/admin/orders/${v.id}/refund`)
          .send({ kind: 'seats', seats: 1, reason: 'หมดแล้ว' })
          .expect(409)
      ).body.error.code,
    ).toBe('NO_UNUSED_SEATS');
    expect(Number((await orderOf(v.id)).refunded_amount)).toBe(300);
    // solo orders have no seats to refund
    const p = await paidSolo(app);
    const so = (await admin.get('/api/admin/orders?status=paid').expect(200)).body.rows.find(
      (x: any) => x.buyer.id === p.me.id,
    );
    expect(
      (
        await admin
          .post(`/api/admin/orders/${so.id}/refund`)
          .send({ kind: 'seats', seats: 1, reason: 'ไม่มีที่นั่ง' })
          .expect(409)
      ).body.error.code,
    ).toBe('NO_UNUSED_SEATS');
  });

  it('a gateway that refuses → 502, nothing changed', async () => {
    await resetPlayerData();
    await getPool().query('TRUNCATE TABLE order_refunds');
    const p = await paidSolo(app);
    const order = (await admin.get('/api/admin/orders').expect(200)).body.rows[0];
    vi.spyOn(paymentProvider(), 'refund').mockRejectedValueOnce(new AppError('PAYMENT_GATEWAY_ERROR', 502));
    const r = await admin
      .post(`/api/admin/orders/${order.id}/refund`)
      .send({ kind: 'full', reason: 'ลูกค้าขอคืน' })
      .expect(502);
    expect(r.body.error.code).toBe('PAYMENT_GATEWAY_ERROR');
    expect((await orderOf(order.id)).status).toBe('paid');
    expect(await one<any>(getPool(), 'SELECT COUNT(*) AS n FROM order_refunds')).toMatchObject({ n: 0 });
    expect((await one<any>(getPool(), 'SELECT status FROM runs WHERE id = ?', [p.runId])).status).toBe('active');
  });

  it('refund candidates: a second paid run of the same player that day, unused', async () => {
    await resetPlayerData();
    const p = await signUp(app);
    const a = (await buy(p.agent, {})).body.order;
    const b = (await buy(p.agent, {})).body.order; // the Payment page opened twice: two pending orders
    await webhook(app, a.order_code, 'paid').expect(200);
    await webhook(app, b.order_code, 'paid').expect(200);
    const c = (await admin.get('/api/admin/refunds/candidates').expect(200)).body;
    expect(c.map((x: any) => [x.order.id, x.why])).toEqual([[b.id, 'duplicate']]);
  });
});

describe('invoices', () => {
  it('school invoice: awaiting until marked paid, then a sale; order detail has the invoice', async () => {
    await resetPlayerData();
    const t = await signUp(app);
    const o = await buy(t.agent, {
      kind: 'school',
      seats: 10,
      method: 'invoice',
      group_name: 'โรงเรียนทดสอบ',
      invoice: { org: 'โรงเรียนทดสอบ', tax_id: '0994000000000', email: 'school@example.org' },
    });
    expect(o.status).toBe(201);
    const id = o.body.order.id;
    let sum = (await admin.get('/api/admin/finance/summary').expect(200)).body;
    expect(sum.sales.amount).toBe(0);
    expect(sum.awaiting).toMatchObject({ count: 1, amount: 600, methods: ['invoice'] });
    const det = (await admin.get(`/api/admin/orders/${id}`).expect(200)).body;
    expect(det).toMatchObject({
      status: 'invoiced',
      invoice: { org: 'โรงเรียนทดสอบ', tax_id: '0994000000000' },
      group: { seats: 10, members: 1 },
    });
    expect(det.invoice_due).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // an unpaid invoice is not refunded (no money received)
    expect(
      (await admin.post(`/api/admin/orders/${id}/refund`).send({ kind: 'full', reason: 'ยกเลิก' }).expect(409)).body
        .error.code,
    ).toBe('NOT_REFUNDABLE');
    const paid = (await admin.post(`/api/admin/orders/${id}/invoice-paid`).send({ reference: 'KBANK-123' }).expect(200))
      .body;
    expect(paid).toMatchObject({ status: 'paid', gateway_ref: 'KBANK-123' });
    expect((await admin.post(`/api/admin/orders/${id}/invoice-paid`).send({}).expect(409)).body.error.code).toBe(
      'NOT_INVOICED',
    );
    sum = (await admin.get('/api/admin/finance/summary').expect(200)).body;
    expect(sum.sales).toMatchObject({ amount: 600, orders: 1, seats: 10 });
    expect((await auditRows('invoice_paid')).at(-1)).toMatchObject({ target: `order:${id}` });
    // unused seats of a paid school order are refunded by hand (bank transfer): provider manual, reference kept
    const spy = vi.spyOn(paymentProvider(), 'refund');
    const r = await admin
      .post(`/api/admin/orders/${id}/refund`)
      .send({ kind: 'seats', seats: 3, reason: 'นักเรียนป่วย 3 คน', reference: 'TR-9' })
      .expect(200);
    expect(spy).not.toHaveBeenCalled();
    expect(r.body.refund).toMatchObject({ provider: 'manual', refund_ref: 'TR-9', amount: 180 });
  });
});

describe('players + GP adjust', () => {
  it('search by phone (full, masked, last 4) or nickname; phones masked', async () => {
    await resetPlayerData();
    const p = await paidSolo(app, {});
    const nick = p.me.nickname;
    for (const text of [p.phone, `08x-xxx-${p.phone.slice(-4)}`, p.phone.slice(-4), nick.slice(0, 4)]) {
      const r = (await admin.get(`/api/admin/players?q=${encodeURIComponent(text)}`).expect(200)).body;
      expect(r.rows.map((x: any) => x.id)).toContain(p.me.id);
      expect(JSON.stringify(r.rows)).not.toContain(p.phone);
    }
    const row = (await admin.get(`/api/admin/players?q=${encodeURIComponent(nick)}`).expect(200)).body.rows[0];
    expect(row).toMatchObject({ id: p.me.id, runs: 1, age_group: 'adult' });
    const det = (await admin.get(`/api/admin/players/${p.me.id}`).expect(200)).body;
    expect(det.orders).toHaveLength(1);
    await admin.get('/api/admin/players/999999').expect(404);
  });

  it('adjust: + and − with a reason → staff_adjust ledger row + audit; never below 0; limits', async () => {
    await resetPlayerData();
    const p = await paidSolo(app);
    const url = `/api/admin/players/${p.me.id}/gp-adjust`;
    await admin.post(url).send({ delta: 100 }).expect(400);
    await admin.post(url).send({ delta: 100, reason: '  ' }).expect(400);
    await admin.post(url).send({ delta: 0, reason: 'ศูนย์' }).expect(400);
    await admin.post(url).send({ delta: 1.5, reason: 'ทศนิยม' }).expect(400);
    expect((await admin.post(url).send({ delta: 5001, reason: 'มากเกิน' }).expect(400)).body.error.code).toBe(
      'GP_ADJUST_TOO_LARGE',
    );
    const r = await admin.post(url).send({ delta: 150, reason: 'ระบบล่มระหว่างเกม' }).expect(200);
    expect(r.body.player).toMatchObject({ id: p.me.id, gp: 150 });
    const row = await one<any>(getPool(), 'SELECT * FROM gp_ledger WHERE id = ?', [r.body.ledger_id]);
    expect(row).toMatchObject({
      user_id: p.me.id,
      delta: 150,
      reason: 'staff_adjust',
      staff_id: adminId,
      note: 'ระบบล่มระหว่างเกม',
    });
    expect((await auditRows('gp_adjust')).at(-1)).toMatchObject({ actor_id: adminId, target: `user:${p.me.id}` });
    const no = await admin.post(url).send({ delta: -151, reason: 'หักเกิน' }).expect(409);
    expect(no.body.error).toMatchObject({ code: 'GP_NOT_ENOUGH', details: { balance: 150 } });
    await admin.post(url).send({ delta: -50, reason: 'แก้ยอดที่ให้เกิน' }).expect(200);
    expect(await ledgerSum(p.me.id)).toBe(100);
    await admin.post('/api/admin/players/999999/gp-adjust').send({ delta: 5, reason: 'ไม่มีคนนี้' }).expect(404);
    // the player's own history shows it
    const h = (await p.agent.get('/api/me/gp-ledger').expect(200)).body;
    expect(JSON.stringify(h)).toContain('staff_adjust');
  });

  it('adjust waits for a redemption that is being saved and counts it, so the balance never goes below 0', async () => {
    await resetPlayerData();
    const p = await paidSolo(app);
    const url = `/api/admin/players/${p.me.id}/gp-adjust`;
    await admin.post(url).send({ delta: 100, reason: 'แต้มตั้งต้น' }).expect(200);
    const conn = await getPool().getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [p.me.id]);
      const pending = admin
        .post(url)
        .send({ delta: -100, reason: 'หักพร้อมกับการแลก' })
        .then((r) => r);
      await new Promise((done) => setTimeout(done, 400));
      await addGp(conn, { userId: p.me.id, delta: -100, reason: 'redeem' });
      await conn.commit();
      expect((await pending).body.error).toMatchObject({ code: 'GP_NOT_ENOUGH', details: { balance: 0 } });
    } finally {
      conn.release();
    }
    expect(await ledgerSum(p.me.id)).toBe(0);
  });
});

describe('CSV', () => {
  it('UTF-8 BOM, Thai headers, masked phones, formulas defused; audited', async () => {
    await resetPlayerData();
    const p = await paidSolo(app);
    await admin
      .post(`/api/admin/players/${p.me.id}/gp-adjust`)
      .send({ delta: 10, reason: '=HYPERLINK("http://x")' })
      .expect(200);
    const o = await admin
      .get('/api/admin/export/orders.csv')
      .buffer(true)
      .parse((res, cb) => {
        let d = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (d += c));
        res.on('end', () => cb(null, d));
      });
    expect(o.status).toBe(200);
    expect(o.headers['content-type']).toMatch(/text\/csv/);
    expect(o.headers['content-disposition']).toContain(`orders-${TEST_DAY}.csv`);
    const text = o.body as string;
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text).toContain('"เลขคำสั่งซื้อ"');
    expect(text).toContain('"ชำระแล้ว"');
    expect(text).not.toContain(p.phone);
    expect(text).toContain(`x-xxx-${p.phone.slice(-4)}`);
    // gp_ledger.created_at is the database clock (not the moved test clock): range from the real day
    const realDay = zonedDate(new Date(), 'Asia/Bangkok');
    const g = await admin
      .get(
        `/api/admin/export/gp-adjust.csv?from=${realDay < TEST_DAY ? realDay : TEST_DAY}&to=${realDay < TEST_DAY ? TEST_DAY : realDay}`,
      )
      .buffer(true)
      .parse((res, cb) => {
        let d = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (d += c));
        res.on('end', () => cb(null, d));
      });
    expect(g.body).toContain(`"'=HYPERLINK(""http://x"")"`);
    for (const t of ['refunds', 'shops']) await admin.get(`/api/admin/export/${t}.csv`).expect(200);
    await admin.get('/api/admin/export/secrets.csv').expect(400);
    expect((await auditRows('finance_export')).length).toBe(4);
  });
});

describe('settings', () => {
  it('GET lists every key with who/when; PUT validates, writes history + audit, reloads the cache', async () => {
    const g = (await admin.get('/api/admin/settings').expect(200)).body;
    expect(g.values.prices).toMatchObject({ solo_adult: 120 });
    expect(g.meta.find((m: any) => m.key === 'prices')).toMatchObject({ editable: true });
    expect(g).not.toHaveProperty('difficulty_stats');
    expect(g.meta.find((m: { key: string }) => m.key === 'difficulty')).toMatchObject({ editable: false });
    const old = g.values.prices;
    const hist0 = (await admin.get('/api/admin/settings/history?key=prices').expect(200)).body.total;
    const next = { ...old, solo_adult: 130 };
    const r = await admin
      .put('/api/admin/settings')
      .send({ changes: { prices: next }, note: 'ปรับราคา' })
      .expect(200);
    expect(r.body.values.prices.solo_adult).toBe(130);
    expect(r.body.meta.find((m: any) => m.key === 'prices').updated_by).toBe('ทดสอบ test_fin_admin');
    // cache: the public settings and a new order use the new price at once
    expect((await settings()).prices.solo_adult).toBe(130);
    expect((await request(app).get('/api/settings/public').expect(200)).body.prices.solo_adult).toBe(130);
    const p = await signUp(app);
    expect((await buy(p.agent, {})).body.order.amount).toBe(130);
    // history
    const h = (await admin.get('/api/admin/settings/history?key=prices').expect(200)).body;
    expect(h.rows[0]).toMatchObject({
      key: 'prices',
      old_value: old,
      new_value: next,
      updated_by: 'ทดสอบ test_fin_admin',
    });
    expect((await auditRows('settings_update')).at(-1)).toMatchObject({ actor_id: adminId, target: 'setting:prices' });
    // unchanged value → no new history row
    await admin
      .put('/api/admin/settings')
      .send({ changes: { prices: next } })
      .expect(200);
    await admin
      .put('/api/admin/settings')
      .send({ changes: { prices: Object.fromEntries(Object.entries(next).reverse()) } })
      .expect(200);
    expect((await admin.get('/api/admin/settings/history?key=prices').expect(200)).body.total).toBe(hist0 + 1);
  });

  it('a bad value is refused and nothing of the batch is written', async () => {
    const before = (await admin.get('/api/admin/settings').expect(200)).body.values;
    const bad = async (changes: Record<string, unknown>, key: string) => {
      const r = await admin.put('/api/admin/settings').send({ changes }).expect(400);
      expect(r.body.error).toMatchObject({ code: 'SETTINGS_INVALID', details: { key } });
    };
    await bad({ redeem: { ...before.redeem, min_gp: 700 }, prices: { ...before.prices, team: -1 } }, 'prices');
    await bad({ prices: { ...before.prices, team: '100' } }, 'prices');
    await bad({ redeem: { ...before.redeem, min_gp: 500, step_gp: 200 } }, 'redeem');
    await bad({ prices: { ...before.prices, team: 35.705 } }, 'prices');
    await bad({ languages: { ...before.languages, enabled: ['en', 'zh'] } }, 'languages');
    await bad({ atk_table: { ...before.atk_table, medium: [400, 750, 1000, 900, 1500, 1750, 2000] } }, 'atk_table');
    await bad({ gp_sources: { ...before.gp_sources, play_divisor: 0 } }, 'gp_sources');
    await bad({ gp_rate: { gp: 100 } }, 'gp_rate');
    await bad({ rank_prizes: [{ board: 'daily', ranks: 'top', gp: 1 }] }, 'rank_prizes');
    await bad({ duel_tiers: { wins: [1, 5, 15, 30] } }, 'duel_tiers');
    await bad({ duel_tiers: { wins: [1, 5, 5, 30, 60] } }, 'duel_tiers');
    const moved = await admin
      .put('/api/admin/settings')
      .send({ changes: { difficulty: before.difficulty } })
      .expect(400);
    expect(moved.body.error.code).toBe('SETTINGS_KEY_MOVED');
    await admin
      .put('/api/admin/settings')
      .send({ changes: { step_rules: {} } })
      .expect(400);
    // keys without a schema keep the stored shape
    await bad({ duel: { ...before.duel, turns: 'five' } }, 'duel');
    expect(
      (
        await admin
          .put('/api/admin/settings')
          .send({ changes: { nope: 1 } })
          .expect(404)
      ).body.error.code,
    ).toBe('SETTING_NOT_FOUND');
    const after = (await admin.get('/api/admin/settings').expect(200)).body.values;
    expect(after.redeem).toEqual(before.redeem);
    expect(after.prices).toEqual(before.prices);
    await admin
      .put('/api/admin/settings')
      .send({
        changes: { languages: { ...before.languages, enabled: ['th', 'en'], fallback: 'en', auto_detect: true } },
      })
      .expect(200);
    expect((await settings()).languages.enabled).toEqual(['th', 'en']);
  });

  it('prices with two decimals that floating point cannot hold exactly (35.70, 19.99, 1.10) are accepted', async () => {
    const before = (await admin.get('/api/admin/settings').expect(200)).body.values;
    await admin
      .put('/api/admin/settings')
      .send({ changes: { prices: { ...before.prices, solo_adult: 35.7, solo_child: 19.99, team: 1.1 } } })
      .expect(200);
    expect((await settings()).prices).toMatchObject({ solo_adult: 35.7, solo_child: 19.99, team: 1.1 });
    await admin
      .put('/api/admin/settings')
      .send({ changes: { prices: before.prices } })
      .expect(200);
  });

  it('GP divisors take one decimal place, other GP sources stay whole', async () => {
    const before = (await admin.get('/api/admin/settings').expect(200)).body.values;
    const g = before.gp_sources;
    const put = (gp_sources: Record<string, number>) =>
      admin.put('/api/admin/settings').send({ changes: { gp_sources } });
    try {
      await put({ ...g, play_divisor_hard: 1.7, play_divisor_medium: 1.7, play_divisor_easy: 1.9 }).expect(200);
      expect((await settings()).gp_sources).toMatchObject({
        play_divisor_hard: 1.7,
        play_divisor_medium: 1.7,
        play_divisor_easy: 1.9,
      });
      await put({ ...g, explore_divisor: 12.5 }).expect(200);
      await put({ ...g, play_divisor_hard: 1.75 }).expect(400);
      await put({ ...g, play_divisor_easy: 0.9 }).expect(400);
      await put({ ...g, checkin: 1.5 }).expect(400);
    } finally {
      await put(g).expect(200);
    }
  });

  it('shape check helpers', () => {
    expect(shapeIssues({ a: 1, b: { c: 'x' } }, { a: 2, b: { c: 'y' }, d: true })).toEqual([]);
    expect(shapeIssues({ a: 1 }, { a: [1] })).toHaveLength(1);
    expect(shapeIssues({ a: 1 }, {})).toEqual([{ path: ['a'], message: 'missing' }]);
    expect(shapeIssues([{ a: 1 }], [{ a: 1 }, { a: 'x' }])[0].path).toEqual([1, 'a']);
    expect(validateSetting('park_hours', null, { open: '17:00', close: '08:30' })).toHaveLength(1);
    expect(validateSetting('park_hours', null, { open: '08:30', close: '16:30', always_open: true })).toEqual([]);
    expect(validateSetting('park_hours', null, { open: '08:30', close: '16:30', always_open: 'yes' })).toHaveLength(1);
    expect(validateSetting('timezone', 'Asia/Bangkok', 'Mars/Base')).toHaveLength(1);
    expect(
      validateSetting('step_to_tier', null, {
        seedling: [0, 4],
        common: [5, 6],
        rare: [7, 8],
        epic: [9, 9],
        legend: [10, 10],
      }),
    ).toEqual([]);
    expect(
      validateSetting('step_to_tier', null, {
        seedling: [0, 3],
        common: [5, 6],
        rare: [7, 8],
        epic: [9, 9],
        legend: [10, 10],
      }),
    ).toHaveLength(1);
    expect(phoneTail('08X-XXX-4521')).toBe('4521');
    expect(phoneTail('081-234-5678')).toBe('0812345678');
    expect(phoneTail('ฟ้าใส')).toBeNull();
    expect(phoneTail('12')).toBeNull();
  });
});

describe('expire-orders job', () => {
  it('pending PromptPay past the QR lifetime → failed (card after its own time); a late payment still fulfils', async () => {
    await resetPlayerData();
    expect(listJobs().some((j) => j.name === 'expire-orders')).toBe(true);
    const a = await signUp(app);
    const pp = (await buy(a.agent, {})).body.order;
    const b = await signUp(app);
    const card = (await buy(b.agent, { method: 'card' })).body.order;
    expect(await expireOrdersJob()).toBe(0);
    setClockOffsetForTests(now().getTime() - Date.now() + 11 * 60_000);
    expect(await expireOrdersJob()).toBe(1);
    expect((await orderOf(pp.id)).status).toBe('failed');
    expect((await orderOf(card.id)).status).toBe('pending');
    const ev = await q<any>(
      getPool(),
      "SELECT * FROM payment_events WHERE order_id = ? AND event_type = 'checkout_expired'",
      [pp.id],
    );
    expect(ev).toHaveLength(1);
    expect(json<any>((await auditRows('orders_expired')).at(-1)!.payload, {})).toMatchObject({ count: 1 });
    setClockOffsetForTests(now().getTime() - Date.now() + 20 * 60_000);
    expect(await expireOrdersJob()).toBe(1);
    expect((await orderOf(card.id)).status).toBe('failed');
    // the gateway confirms the money after all → paid with a run
    await webhook(app, pp.order_code, 'paid').expect(200);
    expect((await orderOf(pp.id)).status).toBe('paid');
    // summary: failed orders are not awaiting and not sales
    const sum = (await admin.get(`/api/admin/finance/summary?from=${TEST_DAY}`).expect(200)).body;
    expect(sum.awaiting.count).toBe(0);
  });
});

describe('qr-print audit', () => {
  it('viewing the codes is not audited, printing is', async () => {
    const n0 = (await auditRows('qr_print')).length;
    await staff.get('/api/admin/stations/qr-print').expect(200);
    expect((await auditRows('qr_print')).length).toBe(n0);
    await staff.post('/api/admin/stations/qr-print/printed').send({}).expect(200);
    const rows = await auditRows('qr_print');
    expect(rows).toHaveLength(n0 + 1);
    expect(rows.at(-1)).toMatchObject({ actor_type: 'staff', target: 'stations' });
  });
});
