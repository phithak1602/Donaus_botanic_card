// Phase 6 acceptance (docs/12 ระยะ 6 "เสร็จเมื่อ"):
//   (a) a new plant at a station whose plant_change allows it reaches the game (GET /stations/:id/brief: name, art,
//       gameAssets, gameItems) through the back office only — new season, plant per station, pictures, items, publish;
//   (b) a new GP→baht rate (PUT /admin/settings) is used by the next redemption while an earlier QR keeps its rate.
// Plus the back office pieces finished with it: explorer spots (GET/PATCH /admin/explore-spots) and the zod shapes of
// settings.legal_docs / settings.receipt. Seasons, plants, cards, spots and settings are put back at the end.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../src/app';
import { closePool, getPool, json, one, q } from '../src/db';
import { now } from '../src/lib/time';
import { reloadSettings } from '../src/settings';
import {
  paidSolo,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
  signUp,
  staffAgent,
  type Agent,
} from './helpers';

const app = createApp();
let admin: Agent;
let staff: Agent;
let adminId = 0;

const TABLES = ['seasons', 'plants', 'card_templates', 'season_stations', 'explore_spots'] as const;
let snap: Record<(typeof TABLES)[number], any[]>;
let settingsBackup: { setting_key: string; setting_value: unknown }[] = [];
let historyFrom = 0;
let stockBackup: { id: number; stock: number | null }[] = [];

const cell = (v: unknown) =>
  v != null && typeof v === 'object' && !(v instanceof Date) && !Buffer.isBuffer(v) ? JSON.stringify(v) : v;
const payloadOf = (p: unknown) => (typeof p === 'string' ? JSON.parse(p) : p);
const auditRows = (action: string) =>
  q<{ actor_id: number | null; target: string; payload: any }>(
    getPool(),
    'SELECT actor_id, target, payload FROM audit_log WHERE action = ? ORDER BY id',
    [action],
  );
const png = (w = 64, h = 64) =>
  sharp({ create: { width: w, height: h, channels: 4, background: { r: 40, g: 120, b: 60, alpha: 1 } } })
    .png()
    .toBuffer();

async function restoreTables() {
  const conn = await getPool().getConnection();
  try {
    await conn.query("SET time_zone = '+00:00'");
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of [...TABLES].reverse()) await conn.query(`DELETE FROM ${t}`);
    for (const t of TABLES)
      for (const r of snap[t]) {
        const cols = Object.keys(r);
        await conn.query(
          `INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
          cols.map((c) => cell(r[c])),
        );
      }
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
}

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
  snap = {} as typeof snap;
  for (const t of TABLES) snap[t] = await q(getPool(), `SELECT * FROM ${t}`);
  // start from the seed spots (no coordinates yet) whatever an earlier, interrupted run left; put back in afterAll
  await getPool().query('UPDATE explore_spots SET lat = NULL, lng = NULL, radius_m = 25, active = 1');
  settingsBackup = await q(getPool(), 'SELECT setting_key, setting_value FROM settings');
  historyFrom = Number(
    (await one<{ n: number }>(getPool(), 'SELECT COALESCE(MAX(id), 0) AS n FROM settings_history'))!.n,
  );
  stockBackup = await q<{ id: number; stock: number | null }>(getPool(), 'SELECT id, stock FROM rewards');
  admin = await staffAgent(app, 'test_p6_admin', 'admin');
  staff = await staffAgent(app, 'test_p6_staff', 'staff');
  adminId = Number((await admin.get('/api/admin/me').expect(200)).body.id);
});
beforeEach(() => setBangkokTime('10:00'));
afterEach(() => resetClock());
afterAll(async () => {
  await resetPlayerData();
  await restoreTables();
  for (const r of settingsBackup)
    await getPool().query('UPDATE settings SET setting_value = ? WHERE setting_key = ?', [
      JSON.stringify(json(r.setting_value, null)),
      r.setting_key,
    ]);
  await getPool().query('DELETE FROM settings_history WHERE id > ?', [historyFrom]);
  await reloadSettings();
  for (const r of stockBackup) await getPool().query('UPDATE rewards SET stock = ? WHERE id = ?', [r.stock, r.id]);
  await getPool().query("DELETE FROM shop_staff WHERE LEFT(login, 8) = 'test_p6_'");
  await getPool().query("DELETE FROM shops WHERE LEFT(name_th, 9) = 'ทดสอบ p6 '");
  await resetStaffData();
  await closePool();
});

// ── back office: explorer spots ────────────────────────────────────────────────────────────────────────────

describe('explorer spots (AdminStations ◇ rows)', () => {
  it('GET: staff session, the 3 seed spots with their explorer card and the plants a spot can show', async () => {
    await request(app).get('/api/admin/explore-spots').expect(401);
    const r = (await staff.get('/api/admin/explore-spots').expect(200)).body;
    expect(r.season_id).toBe(1);
    expect(r.spots.map((s: any) => s.code)).toEqual(['E1', 'E2', 'E3']);
    expect(r.spots[0]).toMatchObject({
      code: 'E1',
      plant: { id: 3, name_th: 'หญ้าต้น', scientific: 'Xanthorrhoea glauca' },
      lat: null,
      lng: null,
      radius_m: 25,
      effective_radius_m: Math.max(25, r.min_radius_m),
      active: true,
      card: { card_no: 'E1/03' },
      plays_today: 0,
      players_today: 0,
      players_now: 0,
    });
    expect(r.players_now).toBe(0);
    expect(r.plant_options.map((p: any) => [p.id, p.card_no, p.spot_id])).toEqual([
      [3, 'E1/03', r.spots[0].id],
      [20, 'E2/03', r.spots[1].id],
      [19, 'E3/03', r.spots[2].id],
    ]);
  });

  it('PATCH coordinates / radius / open-closed: audited in the same change, the player app follows', async () => {
    const { spots } = (await staff.get('/api/admin/explore-spots').expect(200)).body;
    const [e1, e2] = spots;
    const p = await staff
      .patch(`/api/admin/explore-spots/${e1.id}`)
      .send({ lat: 18.887523, lng: 98.86118, radius_m: 60 })
      .expect(200);
    expect(p.body).toMatchObject({ id: e1.id, lat: 18.887523, lng: 98.86118, radius_m: 60, effective_radius_m: 60 });
    await staff.patch(`/api/admin/explore-spots/${e2.id}`).send({ active: false }).expect(200);

    const a = await auditRows('explore_spot_update');
    expect(a).toHaveLength(2);
    expect(a[0].target).toBe(`explore_spot:${e1.id}`);
    expect(payloadOf(a[0].payload)).toEqual({
      code: 'E1',
      before: { lat: null, lng: null, radius_m: 25 },
      after: { lat: 18.887523, lng: 98.86118, radius_m: 60 },
    });
    expect(payloadOf(a[1].payload)).toMatchObject({ before: { active: true }, after: { active: false } });

    const { agent } = await paidSolo(app);
    const list = (await agent.get('/api/explore/spots').expect(200)).body;
    expect(list.map((s: any) => s.code)).toEqual(['E1', 'E3']); // closed E2 is gone
    expect(list[0]).toMatchObject({ lat: 18.887523, lng: 98.86118, radius_m: 60 });
    // a play at E1 counts in the back office (today + "อยู่ตอนนี้" = within the check-in token window)
    const lens = (spotId: number, lat: number | null, lng: number | null, id: string) =>
      agent.post(`/api/explore/${spotId}/plays`).send({
        game_type: 'explorer_lens',
        raw: { rawScore: 1.5, durationMs: 20_000, extra: { shots: [0.5, 0.5, 0.5] } },
        duration_ms: 20_000,
        events_digest: { taps: 3, maxTapsPerSecond: 1 },
        client_started_at: new Date(now().getTime() - 30_000).toISOString(),
        client_play_id: `p6-${id}-${Date.now()}`,
        lat,
        lng,
        accuracy: 10,
      });
    await lens(e1.id, 18.88753, 98.86118, 'e1').expect(200);
    const counted = (await staff.get('/api/admin/explore-spots').expect(200)).body;
    expect(counted.players_now).toBe(1);
    expect(counted.spots[0]).toMatchObject({ plays_today: 1, players_today: 1, players_now: 1 });
    setBangkokTime('11:30'); // past the token window (settings.checkin_token_minutes)
    const later = (await staff.get('/api/admin/explore-spots').expect(200)).body;
    expect(later.spots[0]).toMatchObject({ plays_today: 1, players_now: 0 });
    // closed spot: plays refused
    const play = await agent.post(`/api/explore/${e2.id}/plays`).send({
      game_type: 'explorer_lens',
      raw: { rawScore: 50, durationMs: 9000, extra: { shots: [0.5, 0.5, 0.5] } },
      duration_ms: 9000,
      events_digest: null,
      client_started_at: new Date(Date.now() - 1000).toISOString(),
      client_play_id: `p6-closed-${Date.now()}`,
      lat: null,
      lng: null,
      accuracy: null,
    });
    expect(play.status).toBe(404);
    // clearing coordinates and reopening
    const back = await staff.patch(`/api/admin/explore-spots/${e2.id}`).send({ active: true, lat: null }).expect(200);
    expect(back.body).toMatchObject({ active: true, lat: null });
  });

  it('PATCH plant: only a plant with an explorer card this season, one plant per spot; validation', async () => {
    const { spots } = (await staff.get('/api/admin/explore-spots').expect(200)).body;
    const e1 = spots[0];
    const code = async (body: object, status: number) =>
      (await staff.patch(`/api/admin/explore-spots/${e1.id}`).send(body).expect(status)).body.error.code;
    expect(await code({ plant_id: 4 }, 409)).toBe('NO_EXPLORER_CARD'); // ถังทอง: a station card, no explorer card
    expect(await code({ plant_id: 20 }, 409)).toBe('PLANT_IN_USE');
    expect(await code({ plant_id: 999 }, 404)).toBe('PLANT_NOT_FOUND');
    expect(await code({ radius_m: 2 }, 400)).toBe('VALIDATION');
    expect(await code({ radius_m: 30.5 }, 400)).toBe('VALIDATION');
    expect(await code({ code: 'E9' }, 400)).toBe('VALIDATION');
    expect(await code({}, 400)).toBe('VALIDATION');
    expect(
      (await staff.patch('/api/admin/explore-spots/9999').send({ active: true }).expect(404)).body.error.code,
    ).toBe('SPOT_NOT_FOUND');

    // a fourth explorer card this season (the season copy / card pages would make it): E1 can show it
    const [ins] = await getPool().query<any>(
      `INSERT INTO card_templates (season_id, plant_id, station_id, kind, card_no, review_status, translation_status)
       VALUES (1, 6, NULL, 'explorer', 'E4/04', 'draft', '{"en":"pending","zh":"pending"}')`,
    );
    const r = await staff.patch(`/api/admin/explore-spots/${e1.id}`).send({ plant_id: 6 }).expect(200);
    expect(r.body).toMatchObject({
      plant: { id: 6, name_th: 'กุหลาบพุกาม' },
      card: { template_id: Number(ins.insertId), card_no: 'E4/04' },
    });
    const opts = (await staff.get('/api/admin/explore-spots').expect(200)).body.plant_options;
    expect(opts.find((o: any) => o.id === 3).spot_id).toBeNull(); // หญ้าต้น is free now
    const { agent } = await paidSolo(app);
    const e = (await agent.get('/api/explore/spots').expect(200)).body.find((s: any) => s.code === 'E1');
    expect(e).toMatchObject({ plant: { id: 6 }, template_id: Number(ins.insertId), name: { th: 'กุหลาบพุกาม' } });
    expect(payloadOf((await auditRows('explore_spot_update')).at(-1)!.payload)).toMatchObject({
      before: { plant_id: 3 },
      after: { plant_id: 6 },
    });

    // put the seed back for the other tests
    await staff
      .patch(`/api/admin/explore-spots/${e1.id}`)
      .send({ plant_id: 3, lat: null, lng: null, radius_m: 25 })
      .expect(200);
    await getPool().query('DELETE FROM card_templates WHERE id = ?', [ins.insertId]);
  });
});

// ── back office: legal_docs / receipt settings ──────────────────────────────────────────────────────────────

describe('settings: legal_docs and receipt (AdminSettings)', () => {
  it('editable on the page; shapes checked; the placeholder flag cannot drop while the placeholder text is there', async () => {
    const g = (await admin.get('/api/admin/settings').expect(200)).body;
    expect(
      g.meta.filter((m: any) => ['legal_docs', 'receipt'].includes(m.key)).map((m: any) => [m.key, m.editable]),
    ).toEqual([
      ['legal_docs', true],
      ['receipt', true],
    ]);
    const legal = g.values.legal_docs;
    const receipt = g.values.receipt;
    const bad = async (changes: object) => {
      const r = await admin.put('/api/admin/settings').send({ changes }).expect(400);
      expect(r.body.error.code).toBe('SETTINGS_INVALID');
      return r.body.error.details;
    };
    // placeholder text still in → cannot be marked final
    const d1 = await bad({ legal_docs: { ...legal, terms: { ...legal.terms, placeholder: false } } });
    expect(d1).toMatchObject({ key: 'legal_docs', issues: [{ path: ['terms', 'placeholder'] }] });
    await bad({ legal_docs: { ...legal, privacy: { ...legal.privacy, body: { en: 'x' } } } }); // Thai required
    await bad({ legal_docs: { ...legal, terms: { ...legal.terms, effective_date: '2027-02-30' } } });
    await bad({ legal_docs: { terms: legal.terms } }); // both documents
    await bad({ legal_docs: { ...legal, terms: { ...legal.terms, extra: 1 } } });
    await bad({ receipt: { ...receipt, vat_registered: true, issuer_tax_id: '' } });
    await bad({ receipt: { ...receipt, issuer_tax_id: '123456789012' } });
    await bad({ receipt: { ...receipt, vat_rate_pct: 70 } });
    await bad({ receipt: { ...receipt, issuer_name: ' ' } });
    // all or nothing: a good receipt with a bad legal value changes neither
    await bad({
      receipt: { ...receipt, footer_note: 'ขอบคุณ' },
      legal_docs: { ...legal, terms: { ...legal.terms, version: '' } },
    });
    expect((await admin.get('/api/admin/settings').expect(200)).body.values.receipt.footer_note).toBe(
      receipt.footer_note,
    );

    // the staff role changes these texts, never the prices
    await staff.put('/api/admin/settings').send({ changes: { receipt } }).expect(200);
    await staff
      .put('/api/admin/settings')
      .send({ changes: { receipt, prices: {} } })
      .expect(403);

    // a new version date (text stays the placeholder) and a VAT-registered issuer: saved, history, the player sees it
    const terms = { ...legal.terms, version: '0.1-placeholder', effective_date: '2027-01-10' };
    const nextReceipt = {
      ...receipt,
      issuer_tax_id: '0994000123456',
      vat_registered: true,
      issuer_address: 'ถนนแม่ริม–สะเมิง\nเชียงใหม่ 50180',
    };
    await admin
      .put('/api/admin/settings')
      .send({ changes: { legal_docs: { ...legal, terms }, receipt: nextReceipt }, note: 'ทดสอบ' })
      .expect(200);
    const pub = (await request(app).get('/api/legal/terms?lang=en').expect(200)).body;
    expect(pub).toMatchObject({ version: '0.1-placeholder', effective_date: '2027-01-10', placeholder: true });
    const h = (await admin.get('/api/admin/settings/history?key=receipt').expect(200)).body;
    expect(h.rows[0]).toMatchObject({ key: 'receipt', new_value: { vat_registered: true } });
    expect((await auditRows('settings_update')).map((r) => r.target)).toEqual(
      expect.arrayContaining(['setting:legal_docs', 'setting:receipt']),
    );
    expect((await auditRows('settings_update')).every((r) => r.actor_id === adminId)).toBe(true);
  });
});

// ── (b) GP→baht rate ──────────────────────────────────────────────────────────────────────────────────────

describe('acceptance (b): a new GP rate applies to the next redemption; an earlier QR keeps its rate', () => {
  it('2 ฿ per 100 GP QR, rate → 3 ฿, new QR at 3 ฿, both confirmed at the counter with their own rate', async () => {
    const bcrypt = (await import('bcryptjs')).default;
    const [shop] = await getPool().query<any>(
      "INSERT INTO shops (name_th, name_en, shop_kind, active) VALUES ('ทดสอบ p6 ร้านกาแฟ', 'p6 cafe', 'drink', 1)",
    );
    await getPool().query(
      'INSERT INTO shop_staff (shop_id, display_name, login, password_hash, active) VALUES (?, ?, ?, ?, 1)',
      [shop.insertId, 'พนักงาน p6', 'test_p6_cashier', await bcrypt.hash('shop-pass-1234', 4)],
    );
    const cashier = request.agent(app);
    await cashier
      .post('/api/shop/auth/login')
      .send({ username: 'test_p6_cashier', password: 'shop-pass-1234' })
      .expect(200);

    const p = await signUp(app);
    await getPool().query(
      "INSERT INTO gp_ledger (user_id, delta, reason, note) VALUES (?, 3000, 'staff_adjust', 'p6 test')",
      [p.me.id],
    );
    const before = (await admin.get('/api/admin/settings').expect(200)).body.values.gp_rate;
    expect(before).toEqual({ gp: 100, baht: 2 });

    const old = (await p.agent.post('/api/redemptions').send({ kind: 'discount', gp: 1000 }).expect(201)).body;
    expect(old.baht).toBe(20);

    await admin
      .put('/api/admin/settings')
      .send({ changes: { gp_rate: { gp: 100, baht: 3 } }, note: 'ปรับอัตรา GP' })
      .expect(200);
    expect((await p.agent.get('/api/rewards').expect(200)).body.rate).toMatchObject({ gp: 100, baht: 3 });

    // the next QR uses the new rate and stores it
    const next = (await p.agent.post('/api/redemptions').send({ kind: 'discount', gp: 1000 }).expect(201)).body;
    expect(next.baht).toBe(30);
    const rateOf = async (token: string) =>
      json<any>(
        (await one<any>(getPool(), 'SELECT rate_at_redeem FROM redemptions WHERE token = ?', [token]))!.rate_at_redeem,
        {},
      );
    expect(await rateOf(old.token)).toMatchObject({ gp: 100, baht: 2 });
    expect(await rateOf(next.token)).toMatchObject({ gp: 100, baht: 3 });

    // the earlier QR still shows and confirms at its own rate
    expect((await p.agent.get(`/api/redemptions/${old.token}`).expect(200)).body).toMatchObject({
      status: 'issued',
      gp: 1000,
      baht: 20,
    });
    expect((await cashier.get(`/api/shop/redemptions/${old.token}`).expect(200)).body).toMatchObject({
      gp: 1000,
      max_baht: 20,
    });
    const c1 = (await cashier.post(`/api/shop/redemptions/${old.token}/confirm`).send({ bill_amount: 200 }).expect(200))
      .body;
    expect(c1).toMatchObject({ status: 'redeemed', gp_used: 1000, discount_baht: 20, pay_amount: 180 });
    const c2 = (
      await cashier.post(`/api/shop/redemptions/${next.token}/confirm`).send({ bill_amount: 200 }).expect(200)
    ).body;
    expect(c2).toMatchObject({ status: 'redeemed', gp_used: 1000, discount_baht: 30, pay_amount: 170 });

    // ledger: −1000 twice, balance = 1000; stored discounts keep their own baht after another rate change
    const led = await q<any>(
      getPool(),
      "SELECT delta FROM gp_ledger WHERE user_id = ? AND reason = 'redeem' ORDER BY id",
      [p.me.id],
    );
    expect(led.map((r) => Number(r.delta))).toEqual([-1000, -1000]);
    expect((await p.agent.get('/api/rewards').expect(200)).body.gp_balance).toBe(1000);
    await admin
      .put('/api/admin/settings')
      .send({ changes: { gp_rate: { gp: 100, baht: 1 } } })
      .expect(200);
    const recent = (await p.agent.get('/api/rewards').expect(200)).body.recent;
    expect(recent.map((r: any) => r.baht).sort()).toEqual([20, 30]);
  });
});

// ── (a) plant change reaches the game ─────────────────────────────────────────────────────────────────────

describe('acceptance (a): a new plant at a "staff" station reaches the game with no code change', () => {
  it('new season (copy) → station 8 / 4 get new plants, pictures and items → publish → the brief of a new run uses them', async () => {
    // the season in use is live (the seed season is a draft: approve its cards and publish it first)
    await getPool().query(
      "UPDATE card_templates SET review_status = 'approved', approved_at = UTC_TIMESTAMP(3) WHERE season_id = 1",
    );
    await admin.patch('/api/admin/seasons/1').send({ status: 'live' }).expect(200);
    // a player who bought before: season 1, the seed plants
    const early = await paidSolo(app);
    const b0 = (await early.agent.get('/api/stations/8/brief').expect(200)).body;
    expect(b0.plant.th).toMatchObject({ plantId: 12 });
    const oldName = b0.plant.th.name;

    const sid = (
      await admin
        .post('/api/admin/seasons')
        .send({ name_th: 'ฤดูกาลทดสอบ p6', start_date: '2027-01-01', end_date: '2027-03-31', copy_from: 1 })
        .expect(201)
    ).body.id;
    const st = (await admin.get(`/api/admin/seasons/${sid}/stations`).expect(200)).body;
    expect(st.find((s: any) => s.station_id === 8).plant_change).toBe('staff');
    expect(st.find((s: any) => s.station_id === 4).plant_change).toBe('staff');
    // a "fixed" station refuses (the game is built for its plant)
    expect(
      (await staff.put(`/api/admin/seasons/${sid}/stations/1`).send({ plant_id: 6 }).expect(409)).body.error.code,
    ).toBe('PLANT_FIXED');

    // station 8 (AR rainforest): ใบสีทอง + its card art and the leaf/flower pictures the game asks for
    const s8 = (await staff.put(`/api/admin/seasons/${sid}/stations/8`).send({ plant_id: 9 }).expect(200)).body;
    expect(s8).toMatchObject({ plant: { id: 9, name_th: 'ใบสีทอง' }, plant_is_new: true });
    const t8 = s8.template.id;
    const up = (t: number, slot: string) => staff.post(`/api/admin/card-templates/${t}/images?slot=${slot}`);
    const art = (
      await up(t8, 'art')
        .attach('image', await png(600, 600), 'art.png')
        .expect(201)
    ).body.url;
    const leaf = (
      await up(t8, 'leaf')
        .attach('image', await png(), 'leaf.png')
        .expect(201)
    ).body.url;
    const flower = (
      await up(t8, 'flower')
        .attach('image', await png(), 'flower.png')
        .expect(201)
    ).body.url;

    // station 4 (folk wisdom swipe): กุหลาบพุกาม + the items the game deals
    const s4 = (await staff.put(`/api/admin/seasons/${sid}/stations/4`).send({ plant_id: 6 }).expect(200)).body;
    const t4 = s4.template.id;
    const items = [
      { id: 'leaf_tea', label: { th: 'ชาใบกุหลาบพุกาม', en: 'Leaf tea', zh: '' }, image: null, category: 'folk_remedy' },
      {
        id: 'salad',
        label: { th: 'ยอดอ่อนกินได้', en: '', zh: '' },
        image: '/assets/images/thanaka.webp',
        category: 'food',
      },
    ];
    await staff
      .patch(`/api/admin/card-templates/${t4}`)
      .send({ game_assets: { items }, station_facts: { th: ['หนึ่ง', 'สอง', 'สาม'] } })
      .expect(200);

    // until the season is published, players keep the old plant
    expect((await (await paidSolo(app)).agent.get('/api/stations/8/brief').expect(200)).body.plant.th.plantId).toBe(12);

    // approval is its own flow (tested in admin-cards): mark this season's cards approved, then publish (admin)
    await getPool().query(
      "UPDATE card_templates SET review_status = 'approved', approved_at = UTC_TIMESTAMP(3) WHERE season_id = ?",
      [sid],
    );
    expect(
      (await admin.patch(`/api/admin/seasons/${sid}`).send({ status: 'live', end_live: true }).expect(200)).body.status,
    ).toBe('live');

    // a run bought now plays the new plants: name, art, game pictures, game items — all from the back office
    const { agent } = await paidSolo(app);
    const b8 = (await agent.get('/api/stations/8/brief').expect(200)).body;
    expect(b8.station).toMatchObject({ id: 8, game: 'rainforest_ar' });
    expect(b8.plant.th).toMatchObject({ plantId: 9, name: 'ใบสีทอง', art, gameAssets: { leaf, flower } });
    expect(b8.plant.en.plantId).toBe(9);
    expect(b8.card).toMatchObject({ cardName: 'ใบสีทอง', no: 'No.08/10', seasonName: 'ฤดูกาลทดสอบ p6' });
    const b4 = (await agent.get('/api/stations/4/brief').expect(200)).body;
    expect(b4.plant.th).toMatchObject({ plantId: 6, name: 'กุหลาบพุกาม' });
    expect(b4.plant.th.gameItems).toEqual([
      { id: 'leaf_tea', label: 'ชาใบกุหลาบพุกาม', image: null, category: 'folk_remedy' },
      { id: 'salad', label: 'ยอดอ่อนกินได้', image: '/assets/images/thanaka.webp', category: 'food' },
    ]);
    expect(b4.plant.en.gameItems[0].label).toBe('Leaf tea');
    expect(b4.facts.th).toEqual(['หนึ่ง', 'สอง', 'สาม']);

    // the earlier run stays in its own season: same plant as when it was bought
    const e8 = (await early.agent.get('/api/stations/8/brief').expect(200)).body;
    expect(e8.plant.th).toMatchObject({ plantId: 12, name: oldName });

    const a = await auditRows('season_station_plant');
    expect(a.map((r) => r.target)).toEqual([`season:${sid}:station:8`, `season:${sid}:station:4`]);
    expect((await auditRows('season_publish')).at(-1)).toMatchObject({ actor_id: adminId, target: `season:${sid}` });
  });
});

describe('which season a new run is sold in (seasonFor)', () => {
  it('a draft is used only while no season was ever published; after that only the live season', async () => {
    const { seasonFor } = await import('../src/modules/runs/service');
    const db = getPool();
    const before = await q<{ id: number; status: string }>(db, 'SELECT id, status FROM seasons ORDER BY id');
    const at = now();
    try {
      await db.query("UPDATE seasons SET status = 'draft'");
      const draftOnly = await seasonFor(db, at);
      expect(draftOnly).not.toBeNull(); // fresh seed / dev: the draft season covering today

      // season goes live, then ends; the next season is still a draft covering today → nothing is sold
      await db.query("UPDATE seasons SET status = 'ended' WHERE id = ?", [draftOnly]);
      const [ins] = await db.query<any>(
        "INSERT INTO seasons (name_th, starts_at, ends_at, status) VALUES ('ฤดูกาลถัดไป (ทดสอบ)', ?, ?, 'draft')",
        [new Date(at.getTime() - 86_400_000), new Date(at.getTime() + 86_400_000)],
      );
      expect(await seasonFor(db, at)).toBeNull();

      await db.query("UPDATE seasons SET status = 'live' WHERE id = ?", [ins.insertId]);
      expect(await seasonFor(db, at)).toBe(Number(ins.insertId));
      await db.query('DELETE FROM seasons WHERE id = ?', [ins.insertId]);
    } finally {
      for (const s of before) await db.query('UPDATE seasons SET status = ? WHERE id = ?', [s.status, s.id]);
    }
  });
});
