// Phase 6 · AdminCards / AdminCardEdit: seasons (draft → live → ended), plants per station (plant_change), card
// templates (3 languages, facts, quiz, mascot lines, game pictures + items), completeness, translation, pictures, audit.
// Seasons, plants and card templates are snapshotted first and put back at the end (other suites read the seed).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import type { AdminCardTemplate } from '@bcq/shared';
import { createApp } from '../src/app';
import { config } from '../src/config';
import { closePool, getPool, q } from '../src/db';
import {
  completeCards,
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
let staff: Agent;
let adminId = 0;

const TABLES = ['seasons', 'plants', 'card_templates', 'season_stations'] as const;
let snap: Record<(typeof TABLES)[number], any[]>;

const cell = (v: unknown) =>
  v != null && typeof v === 'object' && !(v instanceof Date) && !Buffer.isBuffer(v) ? JSON.stringify(v) : v;

async function restore() {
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

const auditRows = (action: string) =>
  q<{ actor_id: number | null; target: string; payload: any }>(
    getPool(),
    'SELECT actor_id, target, payload FROM audit_log WHERE action = ? ORDER BY id',
    [action],
  );
const payloadOf = (p: unknown) => (typeof p === 'string' ? JSON.parse(p) : p);
const tplId = async (stationId: number, season = 1) =>
  Number(
    (
      await q<{ id: number }>(
        getPool(),
        'SELECT card_template_id AS id FROM season_stations WHERE season_id = ? AND station_id = ?',
        [season, stationId],
      )
    )[0].id,
  );
const png = (w = 64, h = 64) =>
  sharp({ create: { width: w, height: h, channels: 4, background: { r: 40, g: 120, b: 60, alpha: 1 } } })
    .png()
    .toBuffer();

const fullThai = {
  plant: { location_th: 'สถานี · โรงเรือนทดสอบ' },
  content: {
    th: { front_fact: 'ข้อเท็จจริงสั้น ๆ หน้าการ์ด', traits: 'ลักษณะ', significance: 'ความสำคัญ', did_you_know: 'รู้หรือไม่' },
  },
  quiz: {
    th: { q: 'คำถาม?', choices: ['ถูก', 'ผิด'] },
    en: { q: '', choices: [] },
    zh: { q: '', choices: [] },
    answer: 0,
  },
  station_facts: { th: ['หนึ่ง', 'สอง', 'สาม'] },
  mascot_lines: { th: ['สวัสดี'] },
};

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
  snap = {} as typeof snap;
  for (const t of TABLES) snap[t] = await q(getPool(), `SELECT * FROM ${t}`);
  admin = await staffAgent(app, 'test_cards_admin', 'admin');
  staff = await staffAgent(app, 'test_cards_staff', 'staff');
  adminId = Number((await admin.get('/api/admin/me').expect(200)).body.id);
});
beforeEach(() => setBangkokTime('10:00'));
afterEach(() => resetClock());
afterAll(async () => {
  await resetPlayerData();
  await restore();
  await resetStaffData();
  await closePool();
});

describe('sessions and roles', () => {
  it('401 without a staff session; garden staff read, edit and reach the season status', async () => {
    await request(app).get('/api/admin/seasons').expect(401);
    await request(app).get('/api/admin/card-templates').expect(401);
    await request(app).patch('/api/admin/card-templates/4').send({ card_no: 'X' }).expect(401);
    await request(app).patch('/api/admin/seasons/1').send({ status: 'live' }).expect(401);
    await staff.get('/api/admin/seasons').expect(200);
    await staff.get('/api/admin/plants').expect(200);
    expect((await staff.patch('/api/admin/seasons/1').send({ status: 'live' }).expect(409)).body.error.code).toBe(
      'SEASON_NOT_READY',
    );
  });

  it('there is no approval any more: submit, approve and return are gone and the fields are refused', async () => {
    for (const action of ['submit', 'approve', 'return'])
      await admin.post(`/api/admin/card-templates/4/${action}`).send({ note: 'x' }).expect(404);
    for (const body of [{ botanist_reviewer: 'x' }, { review_note: 'x' }])
      expect((await admin.patch('/api/admin/card-templates/4').send(body).expect(400)).body.error.code).toBe(
        'VALIDATION',
      );
    const card = (await admin.get('/api/admin/card-templates/4').expect(200)).body;
    expect(JSON.stringify(card)).not.toMatch(/approve|botanist|review_status|review_note/);
  });
});

describe('seasons and stations', () => {
  it('season list with progress; publishing an incomplete season is refused with what each card misses', async () => {
    const list = (await admin.get('/api/admin/seasons').expect(200)).body;
    const s1 = list.find((s: any) => s.id === 1);
    expect(s1).toMatchObject({
      status: 'draft',
      start_date: '2026-12-01',
      end_date: '2027-03-31',
      stations: { total: 10, without_card: [] },
      cards: { total: 26, complete: 0 },
      blockers: ['CARDS_INCOMPLETE'],
    });
    const r = await admin.patch('/api/admin/seasons/1').send({ status: 'live' }).expect(409);
    expect(r.body.error.code).toBe('SEASON_NOT_READY');
    const d = r.body.error.details;
    expect(d.blockers).toEqual(['CARDS_INCOMPLETE']);
    expect(d.stations).toEqual([]);
    expect(d.cards).toHaveLength(26);
    expect(d.cards[0]).toMatchObject({ card_no: 'No.01/10', station_id: 1 });
    expect(d.cards[0].missing).toContain('th.traits');
    expect(d.cards[0].missing).not.toContain('th.front_fact');
    expect((await q<any>(getPool(), 'SELECT status FROM seasons WHERE id = 1'))[0].status).toBe('draft');
  });

  it('an old approval does not make an incomplete card publishable', async () => {
    await getPool().query(
      "UPDATE card_templates SET review_status = 'approved', approved_at = UTC_TIMESTAMP(3) WHERE season_id = 1",
    );
    const r = await admin.patch('/api/admin/seasons/1').send({ status: 'live' }).expect(409);
    expect(r.body.error.details.cards).toHaveLength(26);
    await getPool().query("UPDATE card_templates SET review_status = 'draft', approved_at = NULL WHERE season_id = 1");
  });

  it('create copies the newest season (plants per station + every card, as unfinished as they were), audited', async () => {
    await getPool().query(
      'UPDATE card_templates SET translation_status = \'{"en":"checked","zh":"pending"}\' WHERE id = 4',
    );
    const bad = await admin
      .post('/api/admin/seasons')
      .send({ name_th: 'ฤดูกาลทดสอบ', start_date: '2031-05-01', end_date: '2031-04-01' })
      .expect(400);
    expect(bad.body.error.code).toBe('VALIDATION');
    const c = await admin
      .post('/api/admin/seasons')
      .send({ name_th: 'ฤดูกาล 2', name_en: 'Season 2', start_date: '2031-04-01', end_date: '2031-07-31' })
      .expect(201);
    expect(c.body).toMatchObject({
      status: 'draft',
      start_date: '2031-04-01',
      end_date: '2031-07-31',
      cards: { total: 26, complete: 0 },
      stations: { total: 10, without_card: [] },
    });
    const sid = c.body.id;
    const st = (await admin.get(`/api/admin/seasons/${sid}/stations`).expect(200)).body;
    expect(st).toHaveLength(10);
    expect(st[6]).toMatchObject({
      station_id: 7,
      game: 'rootmaze',
      fallback_game: 'fb_camwater',
      plant_change: 'needs_art',
      plant: { id: 4, name_th: 'ถังทอง' },
      plant_is_new: false,
      host_mascot: 'kulab',
    });
    expect(st[6].template).toMatchObject({
      kind: 'hero',
      card_no: 'No.07/10',
      translation: { en: 'pending' },
    });
    expect(st[6].template.id).not.toBe(4);
    const copied = (
      await q<any>(getPool(), 'SELECT content, translation_status FROM card_templates WHERE id = ?', [
        st[6].template.id,
      ])
    )[0];
    expect(payloadOf(copied.content).th.front_fact).toMatch(/^มีสันนูน/);
    expect(payloadOf(copied.translation_status)).toEqual({ en: 'done', zh: 'pending' }); // checked → done
    const a = await auditRows('season_create');
    expect(a.at(-1)).toMatchObject({ actor_id: adminId, target: `season:${sid}` });
    expect(payloadOf(a.at(-1)!.payload)).toMatchObject({ copy_from: 1, copied: { cards: 26, stations: 10 } });
  });

  it('plants per station: fixed refused, needs_art only with art_ready, staff free; same plant twice refused', async () => {
    const sid = Number((await q<any>(getPool(), "SELECT id FROM seasons WHERE name_th = 'ฤดูกาล 2'"))[0].id);
    const put = (station: number, body: object) =>
      admin.put(`/api/admin/seasons/${sid}/stations/${station}`).send(body);
    expect((await put(1, { plant_id: 5 }).expect(409)).body.error.code).toBe('PLANT_FIXED');
    expect((await put(7, { plant_id: 5 }).expect(409)).body.error.code).toBe('NEEDS_ART');
    expect((await put(4, { plant_id: 13 }).expect(409)).body.error.code).toBe('PLANT_IN_USE');
    expect((await put(8, { plant_id: 999 }).expect(404)).body.error.code).toBe('PLANT_NOT_FOUND');

    const oldTpl = await tplId(8, sid);
    const r8 = (await put(8, { plant_id: 9 }).expect(200)).body; // ใบสีทอง: a knowledge card this season, now the station hero card too
    expect(r8).toMatchObject({
      station_id: 8,
      plant: { id: 9, name_th: 'ใบสีทอง' },
      plant_is_new: true,
      host_mascot: 'pruk',
    });
    expect(r8.template).toMatchObject({ kind: 'hero', card_no: 'No.08/10', plant_id: 9, station_id: 8 });
    expect(await q(getPool(), 'SELECT id FROM card_templates WHERE id = ?', [oldTpl])).toHaveLength(0); // nobody held it: removed
    const r7 = (await put(7, { plant_id: 5, art_ready: true, host_mascot: 'bua' }).expect(200)).body;
    expect(r7).toMatchObject({ plant: { id: 5 }, host_mascot: 'bua', plant_is_new: true });
    const m = (await staff.put(`/api/admin/seasons/${sid}/stations/9`).send({ host_mascot: 'kulab' }).expect(200)).body;
    expect(m.host_mascot).toBe('kulab');

    const a = await auditRows('season_station_plant');
    expect(a).toHaveLength(2);
    expect(payloadOf(a[0].payload)).toMatchObject({
      before: { plant_id: 12 },
      after: { plant_id: 9 },
      old_card: { action: 'deleted' },
    });
    expect(await auditRows('season_station_mascot')).toHaveLength(1);
  });

  it('plants: list and create (next number), duplicates refused', async () => {
    const before = (await staff.get('/api/admin/plants').expect(200)).body;
    expect(before.length).toBeGreaterThanOrEqual(26);
    const c = await admin
      .post('/api/admin/plants')
      .send({ name_th: 'เตยทะเล', scientific: 'Pandanus odorifer', default_role: 'hero', element: 'water' })
      .expect(201);
    expect(c.body).toMatchObject({
      id: Math.max(...before.map((p: any) => p.id)) + 1,
      name_th: 'เตยทะเล',
      name_en: null,
      element: 'water',
    });
    expect(
      (
        await admin
          .post('/api/admin/plants')
          .send({ name_th: 'ซ้ำ', scientific: 'Pandanus odorifer', default_role: 'hero' })
          .expect(409)
      ).body.error.code,
    ).toBe('PLANT_EXISTS');
  });
});

describe('card templates', () => {
  it('list with filters (season, kind, translation, station)', async () => {
    const all = (await admin.get('/api/admin/card-templates?season=1').expect(200)).body;
    expect(all).toHaveLength(26);
    expect(all[0]).toMatchObject({ station_id: 1, kind: 'hero', card_no: 'No.01/10' });
    expect(all[0].missing).toContain('th.quiz.q');
    expect((await admin.get('/api/admin/card-templates?season=1&kind=knowledge').expect(200)).body).toHaveLength(9);
    expect(
      (await admin.get('/api/admin/card-templates?season=1&station=7').expect(200)).body.map((x: any) => x.id),
    ).toEqual([4]);
    expect((await admin.get('/api/admin/card-templates?season=1&station=0').expect(200)).body).toHaveLength(16);
    expect((await admin.get('/api/admin/card-templates?season=1&translation=checked').expect(200)).body).toHaveLength(
      0,
    );
    await admin.get('/api/admin/card-templates?season=1&kind=nope').expect(400);
  });

  it('PATCH writes the shapes GET /stations/:id/brief reads: items (folkswipe + fb_planthome), facts, mascot lines', async () => {
    const id = await tplId(4); // folkswipe, fallback options fb_quiz / fb_planthome
    const t = (await admin.get(`/api/admin/card-templates/${id}`).expect(200)).body;
    expect(t.games).toEqual(['folkswipe', 'fb_planthome']);
    expect(t.item_categories.folkswipe).toContain('folk_remedy');
    expect(t.item_categories.fb_planthome).toContain('wetland');

    const items = [
      { id: 'bark', label: { th: 'เปลือกต้น', en: 'Bark', zh: '' }, image: null, category: 'beauty' },
      {
        id: 'home',
        label: { th: 'ป่าฝน', en: '', zh: '' },
        image: '/assets/images/thanaka.webp',
        category: 'rainforest',
      },
    ];
    const p = await staff
      .patch(`/api/admin/card-templates/${id}`)
      .send({
        content: { en: { front_fact: 'Ground bark makes thanaka paste' } },
        station_facts: { th: ['ข้อ 1', 'ข้อ 2', 'ข้อ 3'], en: ['One', 'Two', ''] },
        mascot_lines: { th: ['มาดูทานาคากัน'], zh: ['你好'] },
        game_assets: { items },
      })
      .expect(200);
    expect(p.body.station_facts.en).toEqual(['One', 'Two', '']);
    expect(p.body.game_assets.items).toEqual(items);
    expect(p.body.content.en.front_fact).toBe('Ground bark makes thanaka paste');
    const raw = (
      await q<any>(getPool(), 'SELECT game_assets, station_facts, mascot_lines FROM card_templates WHERE id = ?', [id])
    )[0];
    expect(payloadOf(raw.game_assets).items[0]).toEqual({
      id: 'bark',
      label: { th: 'เปลือกต้น', en: 'Bark' },
      category: 'beauty',
    });
    expect(payloadOf(raw.station_facts)).toEqual({ th: ['ข้อ 1', 'ข้อ 2', 'ข้อ 3'], en: ['One', 'Two'] });

    const { agent } = await paidSolo(app);
    const b = (await agent.get('/api/stations/4/brief').expect(200)).body;
    expect(b.plant.th.gameItems).toEqual([
      { id: 'bark', label: 'เปลือกต้น', image: null, category: 'beauty' },
      { id: 'home', label: 'ป่าฝน', image: '/assets/images/thanaka.webp', category: 'rainforest' },
    ]);
    expect(b.plant.en.gameItems[0].label).toBe('Bark');
    expect(b.plant.en.gameItems[1].label).toBe('ป่าฝน'); // en empty → fallback
    expect(b.facts.th).toEqual(['ข้อ 1', 'ข้อ 2', 'ข้อ 3']);
    expect(b.facts.en).toEqual(['One', 'Two']);
    expect(b.mascot_lines.th).toEqual(['มาดูทานาคากัน']);
    expect(b.mascot_lines.zh).toEqual(['你好']);
    expect(b.plant.en.facts).toEqual(['One', 'Two']);
  });

  it('quiz and the lotus puzzle picture reach the fb_quiz bank / gameAssets; spot-the-difference points', async () => {
    const id = await tplId(6); // lotuspuzzle, fallback fb_quiz
    const quiz = {
      th: { q: 'บัวนี้ได้รับพระราชทานนามปีใด?', choices: ['2555', '2540', '2560'] },
      en: { q: 'Named in which year?', choices: ['2012', '1997', '2017'] },
      zh: { q: '', choices: ['', '', ''] },
      answer: 0,
    };
    await admin.patch(`/api/admin/card-templates/${id}`).send({ quiz }).expect(200);
    const up = await admin
      .post(`/api/admin/card-templates/${id}/images?slot=puzzle`)
      .attach('image', await png(300, 300), 'lotus.png')
      .expect(201);
    expect(up.body.url).toMatch(/^\/uploads\/cards\/t\d+-puzzle-[a-f0-9]+\.webp$/);
    expect(up.body).toMatchObject({ width: 300, height: 300 });
    expect(up.body.template.game_assets.slots.puzzle).toBe(up.body.url);
    expect(existsSync(join(resolve(config().UPLOAD_DIR), 'cards', up.body.url.split('/').pop()))).toBe(true);

    const { agent } = await paidSolo(app);
    const b = (await agent.get('/api/stations/6/brief').expect(200)).body;
    expect(b.plant.th.quiz[0]).toEqual({ q: quiz.th.q, choices: quiz.th.choices, answer: 0 });
    expect(b.plant.en.quiz[0].q).toBe('Named in which year?');
    expect(b.plant.zh.quiz[0].q).toBe('Named in which year?'); // zh empty: not stored, falls back
    expect(b.plant.th.gameAssets.puzzle).toBe(up.body.url);

    const id2 = await tplId(2); // leafseeker, fallback fb_spotdiff
    const spots = [
      { x: 0.25, y: 0.5 },
      { x: 0.75, y: 0.125 },
    ];
    const r = await admin
      .patch(`/api/admin/card-templates/${id2}`)
      .send({
        game_assets: {
          slots: { spotdiff_spots: JSON.stringify(spots), spotdiff_original: '/assets/images/bg_lily.webp' },
        },
      })
      .expect(200);
    expect(r.body.game_assets.slots.spotdiff_spots).toBe(JSON.stringify(spots));
    const b2 = (await agent.get('/api/stations/2/brief').expect(200)).body;
    expect(JSON.parse(b2.plant.th.gameAssets.spotdiff_spots)).toEqual(spots);
    expect(b2.plant.th.gameAssets.spotdiff_original).toBe('/assets/images/bg_lily.webp');
    // removing a slot
    const r2 = await admin
      .patch(`/api/admin/card-templates/${id2}`)
      .send({ game_assets: { slots: { spotdiff_original: null } } })
      .expect(200);
    expect(r2.body.game_assets.slots.spotdiff_original).toBeUndefined();
  });

  it('validation: front fact ≤ 60, quiz answer/partial languages, slots and categories per game, our pictures only', async () => {
    const id4 = await tplId(4);
    const id6 = await tplId(6);
    const code = async (id: number, body: object) =>
      (await admin.patch(`/api/admin/card-templates/${id}`).send(body).expect(400)).body.error.code;
    expect(await code(id4, { content: { th: { front_fact: 'ก'.repeat(61) } } })).toBe('FRONT_FACT_TOO_LONG');
    // Thai marks belong to their letter: 60 letters with tone marks fit
    await admin
      .patch(`/api/admin/card-templates/${id4}`)
      .send({ content: { zh: { front_fact: 'ก่'.repeat(60) } } })
      .expect(200);
    expect(
      await code(id6, {
        quiz: {
          th: { q: 'q', choices: ['a', 'b'] },
          en: { q: '', choices: [] },
          zh: { q: '', choices: [] },
          answer: 2,
        },
      }),
    ).toBe('QUIZ_ANSWER');
    expect(
      await code(id6, {
        quiz: { th: { q: 'q', choices: ['a', ''] }, en: { q: '', choices: [] }, zh: { q: '', choices: [] }, answer: 0 },
      }),
    ).toBe('QUIZ_INCOMPLETE');
    expect(
      await code(id6, {
        quiz: {
          th: { q: 'q', choices: ['a', 'b'] },
          en: { q: 'q', choices: ['a'] },
          zh: { q: '', choices: [] },
          answer: 0,
        },
      }),
    ).toBe('QUIZ_INCOMPLETE');
    expect(await code(id4, { game_assets: { slots: { puzzle: '/assets/images/x.webp' } } })).toBe('SLOT_NOT_USED');
    expect(await code(id6, { game_assets: { slots: { puzzle: 'https://evil.example/x.png' } } })).toBe('IMAGE_URL');
    expect(
      await code(id4, { game_assets: { items: [{ id: 'a', label: { th: 'ก' }, image: null, category: 'ocean' }] } }),
    ).toBe('CATEGORY_NOT_USED');
    expect(
      await code(id6, { game_assets: { items: [{ id: 'a', label: { th: 'ก' }, image: null, category: 'beauty' }] } }),
    ).toBe('ITEMS_NOT_USED');
    expect(
      await code(id4, {
        game_assets: {
          items: [
            { id: 'a', label: { th: 'ก' }, image: null, category: 'food' },
            { id: 'a', label: { th: 'ข' }, image: null, category: 'food' },
          ],
        },
      }),
    ).toBe('ITEM_DUPLICATE');
    expect(await code(await tplId(2), { game_assets: { slots: { spotdiff_spots: '[{"x":2,"y":0}]' } } })).toBe(
      'POINTS_INVALID',
    );
    expect(await code(id4, { nope: 1 })).toBe('VALIDATION');
  });

  it('an incomplete card can be saved, and it becomes complete when the last text is written', async () => {
    const id = await tplId(9);
    const save = async (body: object) =>
      (await staff.patch(`/api/admin/card-templates/${id}`).send(body).expect(200)).body as AdminCardTemplate;
    const keys = async (id: number) =>
      (await staff.get('/api/admin/card-templates?season=1').expect(200)).body.find((c: any) => c.id === id).missing;

    const thai = await save(fullThai);
    expect(thai.missing.filter((k) => k.startsWith('th.'))).toEqual([]);
    expect(thai.missing).toContain('en.traits');
    expect(await keys(id)).toEqual(thai.missing);
    const audited = await auditRows('card_update');
    expect(audited.at(-1)).toMatchObject({ target: `card_template:${id}` });
    expect(payloadOf(audited.at(-1)!.payload)).toMatchObject({ after: { content: { th: { traits: 'ลักษณะ' } } } });

    const emptied = await save({ content: { th: { traits: '' } } });
    expect(emptied.missing).toContain('th.traits');
    await save({ content: { th: { traits: 'ลักษณะ' } } });
  });

  it('translation: checked only when complete; editing the language drops it back to done', async () => {
    const id = await tplId(9); // station 9 has 3-language station facts in the seed
    expect(
      (
        await admin
          .post(`/api/admin/card-templates/${id}/translation`)
          .send({ lang: 'en', checked: true, reviewer: 'คุณแปล' })
          .expect(409)
      ).body.error.code,
    ).toBe('TRANSLATION_INCOMPLETE');
    const en = {
      plant: { location_en: 'Greenhouse 9' },
      content: {
        en: {
          front_fact: 'A wild relative of vanilla',
          traits: 'Climbing orchid',
          significance: 'Rare',
          did_you_know: 'Leaves like betel',
        },
      },
      quiz: {
        th: { q: 'คำถาม?', choices: ['ถูก', 'ผิด'] },
        en: { q: 'Question?', choices: ['Right', 'Wrong'] },
        zh: { q: '', choices: [] },
        answer: 0,
      },
      mascot_lines: { en: ['Hello'] },
    };
    const t = (await staff.patch(`/api/admin/card-templates/${id}`).send(en).expect(200)).body;
    expect(t.missing.filter((k: string) => k.startsWith('en.'))).toEqual([]);
    expect(t.translation.en).toBe('done');
    const c = (
      await staff
        .post(`/api/admin/card-templates/${id}/translation`)
        .send({ lang: 'en', checked: true, reviewer: 'คุณแปล' })
        .expect(200)
    ).body;
    expect(c.translation).toEqual({ en: 'checked', zh: 'pending' });
    expect(
      (await admin.get('/api/admin/card-templates?season=1&translation=done').expect(200)).body.map((x: any) => x.id),
    ).not.toContain(id);
    const d = (
      await staff
        .patch(`/api/admin/card-templates/${id}`)
        .send({ content: { en: { traits: 'Climbing orchid vine' } } })
        .expect(200)
    ).body;
    expect(d.translation.en).toBe('done');
    // a Thai-only change keeps the English check
    await staff.post(`/api/admin/card-templates/${id}/translation`).send({ lang: 'en', checked: true }).expect(200);
    const th = (
      await staff
        .patch(`/api/admin/card-templates/${id}`)
        .send({ content: { th: { traits: 'เถาเลื้อย' } } })
        .expect(200)
    ).body;
    expect(th.translation.en).toBe('checked');
    expect(await auditRows('card_translation')).toHaveLength(2);
  });

  it('pictures: type checked by bytes, size limit, slot per game, art saved on the card, item pictures only stored', async () => {
    const id = await tplId(8); // rainforest_ar + fb_rainforest
    const up = (slot: string) => admin.post(`/api/admin/card-templates/${id}/images?slot=${slot}`);
    expect(
      (await up('art').attach('image', Buffer.from('not a picture at all'), 'x.png').expect(400)).body.error.code,
    ).toBe('IMAGE_INVALID');
    expect((await up('art').expect(400)).body.error.code).toBe('IMAGE_INVALID');
    const big = Buffer.concat([await png(), Buffer.alloc(Math.ceil(config().UPLOAD_MAX_MB * 1024 * 1024) + 10)]);
    expect((await up('art').attach('image', big, 'big.png').expect(413)).body.error.code).toBe('TOO_LARGE');
    expect(
      (
        await up('puzzle')
          .attach('image', await png(), 'a.png')
          .expect(400)
      ).body.error.code,
    ).toBe('SLOT_NOT_USED');
    expect(
      (
        await up('item')
          .attach('image', await png(), 'a.png')
          .expect(400)
      ).body.error.code,
    ).toBe('SLOT_NOT_USED');

    const art = (
      await up('art')
        .attach('image', await png(1200, 1200), 'art.png')
        .expect(201)
    ).body;
    expect(art.template.art_url).toBe(art.url);
    expect(art).toMatchObject({ width: 1200, height: 1200 });
    const meta = await sharp(join(resolve(config().UPLOAD_DIR), 'cards', art.url.split('/').pop())).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 1024, height: 1024 });
    const leaf = (
      await up('leaf')
        .attach('image', await png(), 'leaf.png')
        .expect(201)
    ).body;
    expect(leaf.template.game_assets.slots.leaf).toBe(leaf.url);
    expect(leaf.template.assets).toEqual({ needed: 4, filled: 1 }); // leaf flower fruit bract (AR + fallback share slots)
    const { agent } = await paidSolo(app);
    expect((await agent.get('/api/stations/8/brief').expect(200)).body.plant.th).toMatchObject({
      art: art.url,
      gameAssets: { leaf: leaf.url },
    });

    const item = (
      await admin
        .post(`/api/admin/card-templates/${await tplId(4)}/images?slot=item`)
        .attach('image', await png(), 'i.png')
        .expect(201)
    ).body;
    expect(item.template.game_assets.items.some((i: any) => i.image === item.url)).toBe(false);
    const del = (await admin.delete(`/api/admin/card-templates/${id}/images/leaf`).expect(200)).body;
    expect(del.game_assets.slots.leaf).toBeUndefined();
    const imgAudit = await auditRows('card_image');
    expect(imgAudit.length).toBeGreaterThanOrEqual(4);
    expect(imgAudit.every((r) => r.actor_id === adminId)).toBe(true);
  });
});

describe('season transitions (draft → live → ended; one live season)', () => {
  it('garden staff publish once every card is complete; another live season needs end_live; live locks structure; ended is read-only', async () => {
    const s2 = Number((await q<any>(getPool(), "SELECT id FROM seasons WHERE name_th = 'ฤดูกาล 2'"))[0].id);
    const nr = await admin.patch(`/api/admin/seasons/${s2}`).send({ status: 'live' }).expect(409);
    expect(nr.body.error.code).toBe('SEASON_NOT_READY');
    await completeCards(s2);
    const [last] = await q<any>(
      getPool(),
      'SELECT id FROM card_templates WHERE season_id = ? ORDER BY id DESC LIMIT 1',
      [s2],
    );
    const blank = (
      await staff
        .patch(`/api/admin/card-templates/${last.id}`)
        .send({ content: { zh: { traits: '' } } })
        .expect(200)
    ).body;
    expect(blank.missing).toEqual(['zh.traits']);
    const one = await staff.patch(`/api/admin/seasons/${s2}`).send({ status: 'live' }).expect(409);
    expect(one.body.error.details).toMatchObject({
      blockers: ['CARDS_INCOMPLETE'],
      cards: [{ id: last.id, missing: ['zh.traits'] }],
    });
    await staff
      .patch(`/api/admin/card-templates/${last.id}`)
      .send({ content: { zh: { traits: 'x' } } })
      .expect(200);
    const live = (await staff.patch(`/api/admin/seasons/${s2}`).send({ status: 'live' }).expect(200)).body;
    expect(live).toMatchObject({ status: 'live', blockers: [] });
    expect(new Date(live.starts_at).getTime()).toBeLessThanOrEqual(Date.now() + 365 * 86400_000 * 10); // starts now at the latest

    const s3 = (
      await admin
        .post('/api/admin/seasons')
        .send({ name_th: 'ฤดูกาล 3', start_date: '2032-01-01', end_date: '2032-03-31', copy_from: s2 })
        .expect(201)
    ).body.id;
    const other = await admin.patch(`/api/admin/seasons/${s3}`).send({ status: 'live' }).expect(409);
    expect(other.body.error).toMatchObject({ code: 'ANOTHER_SEASON_LIVE', details: { season_id: s2 } });
    await admin.patch(`/api/admin/seasons/${s3}`).send({ status: 'live', end_live: true }).expect(200);
    const seasons = (await admin.get('/api/admin/seasons').expect(200)).body;
    expect(seasons.find((s: any) => s.id === s2).status).toBe('ended');
    expect(seasons.filter((s: any) => s.status === 'live').map((s: any) => s.id)).toEqual([s3]);

    // live: plants/card numbers/first day fixed, content editable, mascot editable
    expect(
      (await admin.put(`/api/admin/seasons/${s3}/stations/8`).send({ plant_id: 12 }).expect(409)).body.error.code,
    ).toBe('SEASON_LIVE');
    await admin.put(`/api/admin/seasons/${s3}/stations/8`).send({ host_mascot: 'bua' }).expect(200);
    const t3 = await tplId(9, s3);
    expect(
      (await admin.patch(`/api/admin/card-templates/${t3}`).send({ card_no: 'No.99/10' }).expect(409)).body.error.code,
    ).toBe('SEASON_LIVE');
    expect(
      (await admin.patch(`/api/admin/seasons/${s3}`).send({ start_date: '2032-01-02' }).expect(409)).body.error.code,
    ).toBe('SEASON_LIVE');
    const e3 = (
      await admin
        .patch(`/api/admin/card-templates/${t3}`)
        .send({ content: { th: { did_you_know: 'แก้คำผิด' } } })
        .expect(200)
    ).body;
    expect(e3).toMatchObject({ missing: [], locked: { structure: true, content: false } });

    await staff
      .patch(`/api/admin/card-templates/${t3}`)
      .send({ content: { th: { front_fact: 'ข้อความใหม่ของพนักงาน' }, zh: { traits: '' } } })
      .expect(200);
    const { agent } = await paidSolo(app);
    const brief = (await agent.get('/api/stations/9/brief').expect(200)).body;
    expect(brief.card).toMatchObject({ no: 'No.09/10', seasonName: 'ฤดูกาล 3' });
    expect(JSON.stringify(brief)).toContain('ข้อความใหม่ของพนักงาน');
    expect((await staff.get('/api/admin/seasons').expect(200)).body.find((s: any) => s.id === s3)).toMatchObject({
      status: 'live',
      cards: { total: 26, complete: 25 },
      blockers: [],
    });

    // ended: read-only, no way back
    const t2 = await tplId(9, s2);
    expect(
      (
        await admin
          .patch(`/api/admin/card-templates/${t2}`)
          .send({ content: { th: { traits: 'x' } } })
          .expect(409)
      ).body.error.code,
    ).toBe('SEASON_ENDED');
    expect(
      (
        await admin
          .post(`/api/admin/card-templates/${t2}/images?slot=art`)
          .attach('image', await png(), 'a.png')
          .expect(409)
      ).body.error.code,
    ).toBe('SEASON_ENDED');
    expect((await admin.patch(`/api/admin/seasons/${s2}`).send({ status: 'live' }).expect(409)).body.error.code).toBe(
      'SEASON_ENDED',
    );
    expect((await admin.patch(`/api/admin/seasons/${s3}`).send({ status: 'ended' }).expect(200)).body.status).toBe(
      'ended',
    );

    expect(await auditRows('season_publish')).toHaveLength(2);
    expect((await auditRows('season_end')).map((r) => r.target)).toEqual([`season:${s2}`, `season:${s3}`]);
  });
});
