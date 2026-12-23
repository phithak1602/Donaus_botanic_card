// Phase 6 · AdminShops: shops, shop staff accounts, reward items, report per shop, shop login by code (08, 07 admin).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { shopCodeKey, zonedTimeToUtc } from '@bcq/shared';
import { createApp } from '../src/app';
import { config } from '../src/config';
import { closePool, getPool, one, q } from '../src/db';
import { reloadSettings } from '../src/settings';
import {
  insertUser,
  newPhone,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
  staffAgent,
  type Agent,
} from './helpers';

const app = createApp();
let admin: Agent;
let staff: Agent;
let adminId = 0;
let rewardBackup: { id: number; stock: number | null; active: number }[] = [];

const auditRows = (action: string) =>
  q<{ actor_type: string; actor_id: number | null; target: string; payload: any }>(
    getPool(),
    'SELECT actor_type, actor_id, target, payload FROM audit_log WHERE action = ? ORDER BY id',
    [action],
  );
const payloadOf = (p: unknown) => (typeof p === 'string' ? JSON.parse(p) : p);

async function cleanup() {
  await getPool().query("DELETE FROM shop_staff WHERE LEFT(login, 5) = 'test_'");
  await getPool().query("DELETE FROM shops WHERE LEFT(name_th, 5) = 'ทดสอบ'");
  await getPool().query("DELETE FROM rewards WHERE LEFT(name_th, 5) = 'ทดสอบ'");
}

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
  await cleanup();
  rewardBackup = await q(getPool(), 'SELECT id, stock, active FROM rewards');
  admin = await staffAgent(app, 'test_shops_admin', 'admin');
  staff = await staffAgent(app, 'test_shops_staff', 'staff');
  adminId = Number((await admin.get('/api/admin/me').expect(200)).body.id);
});
beforeEach(() => setBangkokTime('10:00'));
afterEach(() => resetClock());
afterAll(async () => {
  await resetPlayerData();
  await cleanup();
  await getPool().query(`UPDATE settings SET setting_value = '{"enabled":true}' WHERE setting_key = 'discount'`);
  for (const r of rewardBackup)
    await getPool().query('UPDATE rewards SET stock = ?, active = ? WHERE id = ?', [r.stock, r.active, r.id]);
  await resetStaffData();
  await closePool();
});

const newShop = (agent: Agent, body: Record<string, unknown>) =>
  agent.post('/api/admin/shops').send({ name_th: 'ทดสอบ ร้าน', kind: 'drink', ...body });

describe('shops', () => {
  it('needs a staff session', async () => {
    await request(app).get('/api/admin/shops').expect(401);
    await request(app).post('/api/admin/shops').send({ name_th: 'ทดสอบ x', kind: 'drink' }).expect(401);
  });

  it('create (code given / default SHOP-NN), list, patch, all audited', async () => {
    const a = await newShop(admin, {
      name_th: 'ทดสอบ ร้านกาแฟเรือนกระจก',
      name_en: 'Glasshouse Café',
      code: 'tst-cafe',
      location_th: 'หน้าโรงเรือน 7',
      location_en: 'In front of Greenhouse 7',
    }).expect(201);
    expect(a.body).toMatchObject({
      code: 'TST-CAFE',
      name_th: 'ทดสอบ ร้านกาแฟเรือนกระจก',
      name_en: 'Glasshouse Café',
      name_zh: null,
      kind: 'drink',
      location_th: 'หน้าโรงเรือน 7',
      location_zh: null,
      active: true,
      staff: [],
    });

    // staff role may manage shops too (08: staff only lose finance + settings)
    const b = await newShop(staff, { name_th: 'ทดสอบ ร้านต้นไม้', kind: 'plants' }).expect(201);
    expect(b.body.code).toBe(`SHOP-${String(b.body.id).padStart(2, '0')}`);

    const list = await admin.get('/api/admin/shops').expect(200);
    expect(list.body.shops.map((s: any) => s.id)).toEqual(expect.arrayContaining([a.body.id, b.body.id]));

    const p = await staff
      .patch(`/api/admin/shops/${a.body.id}`)
      .send({ active: false, kind: 'food', location_en: '', name_zh: '玻璃房咖啡' })
      .expect(200);
    expect(p.body).toMatchObject({ active: false, kind: 'food', location_en: null, name_zh: '玻璃房咖啡' });

    const created = await auditRows('shop_create');
    expect(created.at(-2)).toMatchObject({ actor_type: 'staff', actor_id: adminId, target: `shop:${a.body.id}` });
    expect(payloadOf(created.at(-1)!.payload)).toMatchObject({ code: b.body.code });
    const upd = (await auditRows('shop_update')).at(-1)!;
    expect(upd.target).toBe(`shop:${a.body.id}`);
    expect(payloadOf(upd.payload)).toMatchObject({
      before: { active: true, kind: 'drink', location_en: 'In front of Greenhouse 7', name_zh: null },
      after: { active: false },
    });
  });

  it('code: unique in its loose form, also against default codes; validation', async () => {
    const a = await newShop(admin, { name_th: 'ทดสอบ รหัส', code: 'TST-07' }).expect(201);
    expect((await newShop(admin, { name_th: 'ทดสอบ ซ้ำ', code: 'tst 7' }).expect(400)).body.error.code).toBe(
      'VALIDATION',
    ); // space not allowed
    expect((await newShop(admin, { name_th: 'ทดสอบ ซ้ำ', code: 'TST-7' }).expect(409)).body.error.code).toBe(
      'SHOP_CODE_TAKEN',
    );
    // a shop without a code (plain SQL insert) owns SHOP-<id>
    const [r] = await getPool().query<any>("INSERT INTO shops (name_th, shop_kind) VALUES ('ทดสอบ ไม่มีรหัส', 'food')");
    const bare = Number(r.insertId);
    expect(
      (
        await admin
          .patch(`/api/admin/shops/${a.body.id}`)
          .send({ code: `SHOP-${bare}` })
          .expect(409)
      ).body.error.code,
    ).toBe('SHOP_CODE_TAKEN');
    // its own code again is fine
    await admin.patch(`/api/admin/shops/${a.body.id}`).send({ code: 'TST-07' }).expect(200);

    await admin.post('/api/admin/shops').send({ name_th: '', kind: 'drink' }).expect(400);
    await admin.post('/api/admin/shops').send({ name_th: 'ทดสอบ x', kind: 'bar' }).expect(400);
    await admin.post('/api/admin/shops').send({ name_th: 'ทดสอบ x', kind: 'drink', extra: 1 }).expect(400);
    await admin.patch(`/api/admin/shops/${a.body.id}`).send({}).expect(400);
    expect((await admin.patch('/api/admin/shops/999999').send({ active: true }).expect(404)).body.error.code).toBe(
      'SHOP_NOT_FOUND',
    );
  });

  it('stats and CSV of a range count redeemed QRs only, by Bangkok day', async () => {
    const shop = (await newShop(admin, { name_th: 'ทดสอบ รายงาน', code: 'TST-REP' }).expect(201)).body;
    const user = await insertUser(newPhone(), 'ผู้เล่นรายงาน');
    const reward = (await staff.post('/api/admin/rewards').send({ name_th: 'ทดสอบ พวงกุญแจ', cost_gp: 800 }).expect(201))
      .body;
    const at = (date: string, time: string) => zonedTimeToUtc(date, time, 'Asia/Bangkok');
    const ins = (kind: string, status: string, gp: number, baht: number | null, when: Date) =>
      getPool().query(
        `INSERT INTO redemptions (user_id, kind, reward_id, gp_used, discount_baht, bill_amount, rate_at_redeem, token, expires_at, status, shop_id, redeemed_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, '{}', ?, ?, ?, ?, ?, ?)`,
        [
          user,
          kind,
          kind === 'item' ? reward.id : null,
          gp,
          baht,
          baht == null ? null : baht * 3,
          `T${Math.random().toString(36).slice(2)}`.padEnd(43, 'x').slice(0, 43),
          when,
          status,
          shop.id,
          status === 'redeemed' ? when : null,
          when,
        ],
      );
    await ins('discount', 'redeemed', 1500, 30, at('2031-03-01', '00:00'));
    await ins('item', 'redeemed', 800, null, at('2031-03-01', '09:30'));
    await ins('item', 'redeemed', 800, null, at('2031-03-03', '23:59'));
    await ins('discount', 'redeemed', 500, 10.5, at('2031-03-03', '23:59'));
    await ins('discount', 'redeemed', 500, 10, at('2031-02-28', '23:59'));
    await ins('discount', 'redeemed', 500, 10, at('2031-03-04', '00:00'));
    await ins('discount', 'issued', 999, null, at('2031-03-01', '09:45'));

    const url = '/api/admin/shops/stats?from=2031-03-01&to=2031-03-03';
    expect((await staff.get(url).expect(200)).body).toEqual({
      from: '2031-03-01',
      to: '2031-03-03',
      season_start: '2026-12-01',
      discount: {
        total_baht: 40.5,
        count: 2,
        days: [
          { date: '2031-03-01', baht: 30, count: 1 },
          { date: '2031-03-02', baht: 0, count: 0 },
          { date: '2031-03-03', baht: 10.5, count: 1 },
        ],
      },
      shops: [{ id: shop.id, count: 2, discount_baht: 40.5 }],
      rewards: { total: 2, items: [{ id: reward.id, name_th: 'ทดสอบ พวงกุญแจ', count: 2 }] },
    });
    await staff.delete(`/api/admin/rewards/${reward.id}`).expect(200);
    expect((await staff.get(url)).body.rewards.total).toBe(2);

    const none = (await staff.get('/api/admin/shops/stats?from=2032-01-01&to=2032-01-01').expect(200)).body;
    expect(none).toMatchObject({
      discount: { total_baht: 0, count: 0, days: [{ date: '2032-01-01', baht: 0, count: 0 }] },
      shops: [],
      rewards: { total: 0, items: [] },
    });
    const year = (await staff.get('/api/admin/shops/stats?from=2031-01-01&to=2031-12-31').expect(200)).body;
    expect(year.discount.days).toHaveLength(365);
    expect((await staff.get('/api/admin/shops/stats?from=2031-01-01&to=2033-01-01').expect(400)).body.error.code).toBe(
      'RANGE_TOO_LONG',
    );
    await staff.get('/api/admin/shops/stats?from=2031-03-03&to=2031-03-01').expect(400);
    await request(app).get(url).expect(401);

    const csv = await staff.get('/api/admin/shops/report.csv?from=2031-03-01&to=2031-03-03').expect(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.headers['content-disposition']).toContain('shops-2031-03-01_2031-03-03.csv');
    expect(csv.text.charCodeAt(0)).toBe(0xfeff);
    expect(csv.text).toContain(
      '"2031-03-01","2031-03-03","TST-REP","ทดสอบ รายงาน","เครื่องดื่ม","ร่วมรายการ","0","4","40.5","3600","2"',
    );
    await staff.get('/api/admin/shops/report.csv?from=2031-13-01&to=2031-03-03').expect(400);
    expect((await auditRows('shop_report_export')).at(-1)!.target).toBe('shops');
  });
});

describe('shop staff accounts', () => {
  let shopId = 0;
  beforeAll(async () => {
    shopId = (await newShop(admin, { name_th: 'ทดสอบ ร้านบัญชี', code: 'TST-ACC' }).expect(201)).body.id;
  });

  it('create (given / generated password), never returns or audits a hash or password; login works', async () => {
    const a = await admin
      .post(`/api/admin/shops/${shopId}/staff`)
      .send({ display_name: 'มะลิ', username: 'test_mali', role: 'lead', password: 'mali-pass-1234' })
      .expect(201);
    expect(a.body.password).toBe('mali-pass-1234');
    expect(a.body.staff).toEqual({
      id: expect.any(Number),
      shop_id: shopId,
      display_name: 'มะลิ',
      username: 'test_mali',
      role: 'lead',
      active: true,
      last_login_at: null,
      created_at: expect.any(String),
    });
    const g = await staff
      .post(`/api/admin/shops/${shopId}/staff`)
      .send({ display_name: 'ต้นหอม', username: 'test_tonhom' })
      .expect(201);
    expect(g.body.password).toMatch(/^[A-Za-z2-9]{10}$/);
    expect(g.body.staff.role).toBe('staff');

    const row = await one<{ password_hash: string }>(getPool(), 'SELECT password_hash FROM shop_staff WHERE id = ?', [
      g.body.staff.id,
    ]);
    expect(row!.password_hash).toMatch(/^\$2[aby]\$10\$/);
    const list = (await admin.get('/api/admin/shops').expect(200)).body.shops.find((s: any) => s.id === shopId);
    expect(list.staff.map((s: any) => s.username)).toEqual(['test_mali', 'test_tonhom']);
    expect(JSON.stringify(list)).not.toMatch(/password|\$2[aby]\$/);
    const audits = await auditRows('shop_staff_create');
    expect(JSON.stringify(audits)).not.toContain('mali-pass-1234');
    expect(JSON.stringify(audits)).not.toContain(g.body.password);
    expect(payloadOf(audits.at(-1)!.payload)).toMatchObject({
      shop_id: shopId,
      username: 'test_tonhom',
      password: 'generated',
    });

    const shop = request.agent(app);
    const me = await shop
      .post('/api/shop/auth/login')
      .send({ username: 'test_tonhom', password: g.body.password, shop_code: 'tst-acc' })
      .expect(200);
    expect(me.body).toMatchObject({ username: 'test_tonhom', code: 'TST-ACC', shop: { id: shopId } });
  });

  it('duplicate username, validation, unknown shop', async () => {
    expect(
      (
        await admin
          .post(`/api/admin/shops/${shopId}/staff`)
          .send({ display_name: 'x', username: 'TEST_MALI' })
          .expect(409)
      ).body.error.code,
    ).toBe('LOGIN_TAKEN');
    await admin.post(`/api/admin/shops/${shopId}/staff`).send({ display_name: 'x', username: 'a b' }).expect(400);
    await admin
      .post(`/api/admin/shops/${shopId}/staff`)
      .send({ display_name: 'x', username: 'test_short', password: 'short' })
      .expect(400);
    await admin.post(`/api/admin/shops/${shopId}/staff`).send({ display_name: '', username: 'test_empty' }).expect(400);
    expect(
      (
        await admin
          .post('/api/admin/shops/999999/staff')
          .send({ display_name: 'x', username: 'test_nobody' })
          .expect(404)
      ).body.error.code,
    ).toBe('SHOP_NOT_FOUND');
  });

  it('reset password (old one stops working, open sessions end at once), disable (session ends at once), audited', async () => {
    const id = Number(
      (await one<{ id: number }>(getPool(), "SELECT id FROM shop_staff WHERE login = 'test_mali'"))!.id,
    );
    const cashier = request.agent(app);
    await cashier.post('/api/shop/auth/login').send({ username: 'test_mali', password: 'mali-pass-1234' }).expect(200);
    await cashier.get('/api/shop/me').expect(200);

    const r = await admin.post(`/api/admin/shop-staff/${id}/password`).send({}).expect(200);
    expect(r.body.password).toMatch(/^[A-Za-z2-9]{10}$/);
    // the session made with the old password is over
    const gone = await cashier.get('/api/shop/me').expect(401);
    expect(gone.body.error.code).toBe('NO_SESSION');
    await request(app)
      .post('/api/shop/auth/login')
      .send({ username: 'test_mali', password: 'mali-pass-1234' })
      .expect(401);
    const fresh = request.agent(app);
    await fresh.post('/api/shop/auth/login').send({ username: 'test_mali', password: r.body.password }).expect(200);
    await fresh.get('/api/shop/me').expect(200);
    // even when the same password is typed again: every reset ends the sessions
    await admin.post(`/api/admin/shop-staff/${id}/password`).send({ password: r.body.password }).expect(200);
    await fresh.get('/api/shop/me').expect(401);
    await admin.post(`/api/admin/shop-staff/${id}/password`).send({ password: 'new-pass-5678' }).expect(200);
    await cashier.post('/api/shop/auth/login').send({ username: 'test_mali', password: 'new-pass-5678' }).expect(200);
    await cashier.get('/api/shop/me').expect(200);
    const pw = await auditRows('shop_staff_password');
    expect(pw.at(-1)).toMatchObject({ actor_id: adminId, target: `shop_staff:${id}` });
    expect(JSON.stringify(pw)).not.toContain('new-pass-5678');

    const d = await staff
      .patch(`/api/admin/shop-staff/${id}`)
      .send({ active: false, display_name: 'มะลิ ใจดี' })
      .expect(200);
    expect(d.body).toMatchObject({ active: false, display_name: 'มะลิ ใจดี', role: 'lead' });
    await cashier.get('/api/shop/me').expect(401);
    await request(app)
      .post('/api/shop/auth/login')
      .send({ username: 'test_mali', password: 'new-pass-5678' })
      .expect(401);
    expect(payloadOf((await auditRows('shop_staff_update')).at(-1)!.payload)).toMatchObject({
      before: { active: true, display_name: 'มะลิ' },
      after: { active: false },
    });

    await admin.patch(`/api/admin/shop-staff/${id}`).send({ role: 'boss' }).expect(400);
    await admin.patch(`/api/admin/shop-staff/${id}`).send({ password_hash: 'x' }).expect(400);
    expect((await admin.patch('/api/admin/shop-staff/999999').send({ active: true }).expect(404)).body.error.code).toBe(
      'SHOP_STAFF_NOT_FOUND',
    );
    await admin.patch(`/api/admin/shop-staff/${id}`).send({ active: true }).expect(200);
  });
});

describe('shop login by code', () => {
  it('ShopMe.code; shop_code checked after the password; old SHOP-NN form via the default code', async () => {
    const shop = (await newShop(admin, { name_th: 'ทดสอบ ล็อกอิน', location_th: 'ทางเข้า' }).expect(201)).body;
    await admin
      .post(`/api/admin/shops/${shop.id}/staff`)
      .send({ display_name: 'แก้ว', username: 'test_kaew', password: 'kaew-pass-1234' })
      .expect(201);
    const n = String(shop.id);

    const me = await request(app)
      .post('/api/shop/auth/login')
      .send({ username: 'test_kaew', password: 'kaew-pass-1234' })
      .expect(200);
    expect(me.body.code).toBe(shop.code);
    expect(me.body.shop).toMatchObject({ id: shop.id, kind: 'drink', location: { th: 'ทางเข้า' } });

    for (const typed of [shop.code, shop.code.toLowerCase(), `shop ${n}`, `SHOP-0${n}`]) {
      await request(app)
        .post('/api/shop/auth/login')
        .send({ username: 'test_kaew', password: 'kaew-pass-1234', shop_code: typed })
        .expect(200);
    }
    const wrong = await request(app)
      .post('/api/shop/auth/login')
      .send({ username: 'test_kaew', password: 'kaew-pass-1234', shop_code: 'TST-ACC' })
      .expect(401);
    expect(wrong.body.error.code).toBe('SHOP_CODE_MISMATCH');
    expect(payloadOf((await auditRows('shop_login_failed')).at(-1)!.payload)).toMatchObject({ reason: 'shop_code' });
    // a wrong password never reveals the code check
    expect(
      (
        await request(app)
          .post('/api/shop/auth/login')
          .send({ username: 'test_kaew', password: 'nope-nope', shop_code: 'TST-ACC' })
          .expect(401)
      ).body.error.code,
    ).toBe('LOGIN_FAILED');
    expect(shopCodeKey('SHOP-03')).toBe(shopCodeKey('shop 3'));

    // a custom code replaces the default one
    await admin.patch(`/api/admin/shops/${shop.id}`).send({ code: 'GARDEN-1' }).expect(200);
    await request(app)
      .post('/api/shop/auth/login')
      .send({ username: 'test_kaew', password: 'kaew-pass-1234', shop_code: `SHOP-${n}` })
      .expect(401);
    await request(app)
      .post('/api/shop/auth/login')
      .send({ username: 'test_kaew', password: 'kaew-pass-1234', shop_code: 'garden-01' })
      .expect(200);

    const last = await one<{ last_login_at: Date | null }>(
      getPool(),
      "SELECT last_login_at FROM shop_staff WHERE login = 'test_kaew'",
    );
    expect(last!.last_login_at).not.toBeNull();

    // GET /shops carries the location (public, active shops only)
    const shops = (await request(app).get('/api/shops').expect(200)).body;
    expect(shops.find((s: any) => s.id === shop.id)).toMatchObject({ location: { th: 'ทางเข้า' } });
  });
});

describe('rewards', () => {
  it('list, create and patch for all staff; stock null = unlimited; audited', async () => {
    const list = await staff.get('/api/admin/rewards').expect(200);
    expect(list.body.length).toBeGreaterThan(0);
    expect(list.body[0]).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        cost_gp: expect.any(Number),
        active: expect.any(Boolean),
        redeemed: expect.any(Number),
      }),
    );

    await staff.post('/api/admin/rewards').send({ name_th: 'ทดสอบ ของ', cost_gp: 100 }).expect(201);
    const c = await admin
      .post('/api/admin/rewards')
      .send({ name_th: 'ทดสอบ เข็มกลัด', name_en: 'Pin', cost_gp: 700, kind: 'card' })
      .expect(201);
    expect(c.body).toMatchObject({
      name_th: 'ทดสอบ เข็มกลัด',
      name_en: 'Pin',
      name_zh: null,
      cost_gp: 700,
      stock: null,
      kind: 'card',
      image: null,
      active: true,
      redeemed: 0,
    });
    expect((await auditRows('reward_create')).at(-1)).toMatchObject({
      actor_id: adminId,
      target: `reward:${c.body.id}`,
    });

    const p = await admin.patch(`/api/admin/rewards/${c.body.id}`).send({ stock: 5, active: false }).expect(200);
    expect(p.body).toMatchObject({ stock: 5, active: false });
    expect(payloadOf((await auditRows('reward_update')).at(-1)!.payload)).toEqual({
      before: { stock: null, active: true },
      after: { stock: 5, active: false },
    });
    const back = await admin.patch(`/api/admin/rewards/${c.body.id}`).send({ stock: null, active: true }).expect(200);
    expect(back.body.stock).toBeNull();
    expect((await staff.patch(`/api/admin/rewards/${c.body.id}`).send({ stock: 1 }).expect(200)).body.stock).toBe(1);

    await admin.post('/api/admin/rewards').send({ name_th: 'ทดสอบ', cost_gp: 0 }).expect(400);
    await admin.post('/api/admin/rewards').send({ name_th: 'ทดสอบ', cost_gp: 10, stock: -1 }).expect(400);
    await admin.post('/api/admin/rewards').send({ name_th: 'ทดสอบ', cost_gp: 10.5 }).expect(400);
    await admin.post('/api/admin/rewards').send({ name_th: 'ทดสอบ', cost_gp: 10, kind: 'car' }).expect(400);
    expect((await admin.patch('/api/admin/rewards/999999').send({ stock: 1 }).expect(404)).body.error.code).toBe(
      'REWARD_NOT_FOUND',
    );
  });

  it('bill discount switch: all staff, audited; while off a player gets no discount QR', async () => {
    await request(app).get('/api/admin/bill-discount').expect(401);
    await request(app).put('/api/admin/bill-discount').send({ enabled: false }).expect(401);
    expect((await staff.get('/api/admin/bill-discount').expect(200)).body).toEqual({ enabled: true });
    const { signUp } = await import('./helpers');
    const p = await signUp(app);
    await getPool().query(
      "INSERT INTO gp_ledger (user_id, delta, reason, note) VALUES (?, 1000, 'staff_adjust', 'test')",
      [p.me.id],
    );
    expect((await p.agent.get('/api/rewards').expect(200)).body.discount_on).toBe(true);

    expect((await staff.put('/api/admin/bill-discount').send({ enabled: false }).expect(200)).body).toEqual({
      enabled: false,
    });
    expect((await auditRows('bill_discount_update')).at(-1)).toMatchObject({
      actor_type: 'staff',
      target: 'setting:discount',
    });
    expect(payloadOf((await auditRows('bill_discount_update')).at(-1)!.payload)).toEqual({
      before: true,
      after: false,
    });
    expect((await admin.get('/api/admin/bill-discount').expect(200)).body).toEqual({ enabled: false });
    expect((await p.agent.get('/api/rewards').expect(200)).body.discount_on).toBe(false);
    const off = await p.agent.post('/api/redemptions').send({ kind: 'discount', gp: 500 }).expect(409);
    expect(off.body.error.code).toBe('DISCOUNT_OFF');

    await admin.put('/api/admin/bill-discount').send({ enabled: 'no' }).expect(400);
    await admin.put('/api/admin/bill-discount').send({}).expect(400);
    await admin.put('/api/admin/bill-discount').send({ enabled: true }).expect(200);
    await p.agent.post('/api/redemptions').send({ kind: 'discount', gp: 500 }).expect(201);
  });

  it('GET /rewards (player) shows kind + image; stock 0 = not available', async () => {
    const c = (
      await admin
        .post('/api/admin/rewards')
        .send({ name_th: 'ทดสอบ เมล็ด', cost_gp: 1, stock: 0, kind: 'seeds' })
        .expect(201)
    ).body;
    const { signUp } = await import('./helpers');
    const p = await signUp(app);
    const items = (await p.agent.get('/api/rewards').expect(200)).body.items;
    expect(items.find((w: any) => w.id === c.id)).toMatchObject({
      kind: 'seeds',
      image: null,
      stock: 0,
      available: false,
    });
  });

  it('image upload: all staff, sniffed type, stored under UPLOAD_DIR/rewards, replace + delete, audited', async () => {
    const c = (await admin.post('/api/admin/rewards').send({ name_th: 'ทดสอบ ภาพ', cost_gp: 50 }).expect(201)).body;
    // 1×1 PNG
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    await staff.post(`/api/admin/rewards/${c.id}/image`).attach('image', png, 'a.png').expect(200);
    await staff.delete(`/api/admin/rewards/${c.id}/image`).expect(200);
    expect(
      (
        await admin
          .post(`/api/admin/rewards/${c.id}/image`)
          .attach('image', Buffer.from('not an image'), 'a.png')
          .expect(400)
      ).body.error.code,
    ).toBe('IMAGE_INVALID');
    expect((await admin.post(`/api/admin/rewards/${c.id}/image`).send({}).expect(400)).body.error.code).toBe(
      'IMAGE_INVALID',
    );

    const up = await admin.post(`/api/admin/rewards/${c.id}/image`).attach('image', png, 'a.png').expect(200);
    const base = config().UPLOAD_PUBLIC_URL.replace(/\/$/, '');
    expect(up.body.image).toMatch(new RegExp(`^${base}/rewards/r${c.id}-[a-f0-9]+\\.(webp|png)$`));
    const file = (u: string) => join(resolve(config().UPLOAD_DIR), 'rewards', u.split('/').pop()!);
    expect(existsSync(file(up.body.image))).toBe(true);
    await request(app).get(up.body.image).expect(200);

    const again = await admin.post(`/api/admin/rewards/${c.id}/image`).attach('image', png, 'b.png').expect(200);
    expect(existsSync(file(up.body.image))).toBe(false);
    const del = await admin.delete(`/api/admin/rewards/${c.id}/image`).expect(200);
    expect(del.body.image).toBeNull();
    expect(existsSync(file(again.body.image))).toBe(false);
    const audits = await auditRows('reward_image');
    expect(audits.at(-1)).toMatchObject({ target: `reward:${c.id}` });
    expect(payloadOf(audits.at(-1)!.payload)).toMatchObject({ before: again.body.image, after: null });
  });
});

describe('tree exchange back office', () => {
  const TREE_REWARD = 7;
  let original = '';
  const stored = async () =>
    (
      await one<{ v: string }>(
        getPool(),
        "SELECT CAST(setting_value AS CHAR) AS v FROM settings WHERE setting_key = 'tree_exchange'",
      )
    )?.v ?? '';
  const restore = async () => {
    await getPool().query('DELETE FROM redemptions WHERE tree_day IS NOT NULL');
    await getPool().query('DELETE FROM tree_days');
    await getPool().query("UPDATE settings SET setting_value = ? WHERE setting_key = 'tree_exchange'", [original]);
    await reloadSettings();
  };
  const validTree = () => ({
    enabled: false,
    start_date: null,
    total: 100,
    first_day: 20,
    per_day: 10,
    start_price: 9000,
    min_price: 9000,
    max_price: 12000,
    step_percent: 10,
    per_phone_per_day: 1,
    pickup: { th: '', en: '', zh: '' },
    qr_minutes: 15,
    open_claim: true,
  });

  beforeAll(async () => {
    original = await stored();
  });
  beforeEach(restore);
  afterAll(restore);

  it('GET shows today numbers after one redemption; PUT changes only the switch and the pickup', async () => {
    await request(app).get('/api/admin/tree').expect(401);
    await request(app)
      .put('/api/admin/tree')
      .send({ enabled: false, pickup: { th: '', en: '', zh: '' } })
      .expect(401);
    const off = (await staff.get('/api/admin/tree').expect(200)).body;
    expect(off).toEqual({
      enabled: false,
      open_claim: true,
      start_date: null,
      today: null,
      given_total: 0,
      total: 100,
      pickup: {},
    });

    await getPool().query(
      `UPDATE settings SET setting_value = JSON_MERGE_PATCH(setting_value, ?) WHERE setting_key = 'tree_exchange'`,
      [JSON.stringify({ enabled: true, start_date: '2027-01-15', first_day: 20 })],
    );
    await reloadSettings();
    const { signUp } = await import('./helpers');
    const p = await signUp(app);
    await getPool().query(
      "INSERT INTO gp_ledger (user_id, delta, reason, note) VALUES (?, 20000, 'staff_adjust', 'test')",
      [p.me.id],
    );
    await p.agent.post('/api/redemptions').send({ kind: 'item', reward_id: TREE_REWARD }).expect(201);
    const on = (await staff.get('/api/admin/tree').expect(200)).body;
    expect(on).toMatchObject({
      enabled: true,
      start_date: '2027-01-15',
      today: { quota: 20, given: 0, live: 1, left: 19, price_gp: 9000 },
      given_total: 0,
      total: 100,
    });

    const before = JSON.parse(await stored());
    const pickup = { th: 'จุดรับต้นไม้หน้าเรือนกระจก', en: 'Glasshouse desk', zh: '温室前' };
    const put = (await staff.put('/api/admin/tree').send({ enabled: false, pickup }).expect(200)).body;
    expect(put).toMatchObject({ enabled: false, pickup });
    const after = JSON.parse(await stored());
    expect(after).toEqual({ ...before, enabled: false, pickup });
    const row = (await auditRows('tree_update')).at(-1)!;
    expect(row).toMatchObject({ actor_type: 'staff', actor_id: expect.any(Number), target: 'setting:tree_exchange' });
    expect(payloadOf(row.payload)).toEqual({
      before: { enabled: true, pickup: { th: '', en: '', zh: '' } },
      after: { enabled: false, pickup },
    });
    const hist = await one<{ n: number }>(
      getPool(),
      "SELECT COUNT(*) AS n FROM settings_history WHERE setting_key = 'tree_exchange'",
    );
    expect(Number(hist?.n)).toBeGreaterThan(0);
  });

  it('PUT refuses bad bodies and enabling without a Thai pickup', async () => {
    const empty = { th: '', en: '', zh: '' };
    expect(
      (await admin.put('/api/admin/tree').send({ enabled: true, pickup: empty }).expect(400)).body.error.code,
    ).toBe('VALIDATION');
    await admin
      .put('/api/admin/tree')
      .send({ enabled: false, pickup: { th: 'x'.repeat(121), en: '', zh: '' } })
      .expect(400);
    await admin.put('/api/admin/tree').send({ enabled: 'yes', pickup: empty }).expect(400);
    await admin.put('/api/admin/tree').send({ enabled: false }).expect(400);
    await admin
      .put('/api/admin/tree')
      .send({ enabled: true, pickup: { th: 'หน้าเรือน', en: '', zh: '' } })
      .expect(200);
    expect(JSON.parse(await stored()).enabled).toBe(true);
  });

  it('tree_exchange in settings is tester-only and keeps its minimums', async () => {
    const put = (v: unknown, who: Agent = admin) =>
      who.put('/api/admin/settings').send({ changes: { tree_exchange: v } });
    expect((await put({ ...validTree(), per_day: 12 }, staff).expect(403)).body.error.code).toBe('ADMIN_ONLY');
    await put({ ...validTree(), per_day: 12, start_date: '2027-02-01' }).expect(200);
    expect(JSON.parse(await stored())).toMatchObject({ per_day: 12, start_date: '2027-02-01' });
    expect((await put({ ...validTree(), min_price: 13000 }).expect(400)).body.error.code).toBe('SETTINGS_INVALID');
    await put({ ...validTree(), qr_minutes: 0 }).expect(400);
    await put({ ...validTree(), start_date: '01/02/2027' }).expect(400);
    await put({ ...validTree(), total: 0 }).expect(400);
    await put({ ...validTree(), first_day: 0 }).expect(200);
  });

  it('keeps the tree reward out of the list, refuses to create or delete it', async () => {
    const list = (await staff.get('/api/admin/rewards').expect(200)).body;
    expect(list.some((r: { id: number; kind: string | null }) => r.id === TREE_REWARD || r.kind === 'tree')).toBe(
      false,
    );
    expect(
      (await admin.post('/api/admin/rewards').send({ name_th: 'ทดสอบ ต้นไม้', cost_gp: 10, kind: 'tree' }).expect(400))
        .body.error.code,
    ).toBe('VALIDATION');
    const c = (
      await admin.post('/api/admin/rewards').send({ name_th: 'ทดสอบ อื่น', cost_gp: 10, kind: 'card' }).expect(201)
    ).body;
    await admin.patch(`/api/admin/rewards/${c.id}`).send({ kind: 'tree' }).expect(400);
    expect((await admin.delete(`/api/admin/rewards/${TREE_REWARD}`).expect(409)).body.error.code).toBe(
      'TREE_REWARD_FIXED',
    );
    const kept = await one<{ deleted_at: Date | null }>(getPool(), 'SELECT deleted_at FROM rewards WHERE id = ?', [
      TREE_REWARD,
    ]);
    expect(kept?.deleted_at).toBeNull();
  });
});
