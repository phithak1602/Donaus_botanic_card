import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { AdminStationContent, StationBrief, StationIntro } from '@bcq/shared';
import { maxAtkByMode } from '@bcq/shared';
import { createApp } from '../src/app';
import { config } from '../src/config';
import { closePool, getPool, json, one, q } from '../src/db';
import { cameraIssues } from '../src/modules/admin/camera';
import { liveByStation } from '../src/modules/admin/live';
import { now } from '../src/lib/time';
import { settings } from '../src/settings';
import {
  insertPlay,
  paidSolo,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
  snapshotStations,
  staffAgent,
  stationQr,
  type Agent,
} from './helpers';

const app = createApp();
const uploaded: string[] = [];
let restoreStations: () => Promise<void>;
let restoreContent: () => Promise<void>;

async function snapshotContent() {
  const houses = await q<{
    id: number;
    house_name_th: string;
    house_name_en: string | null;
    house_name_zh: string | null;
  }>(getPool(), 'SELECT id, house_name_th, house_name_en, house_name_zh FROM stations');
  const seats = await q<{ season_id: number; station_id: number; host_mascot: string }>(
    getPool(),
    'SELECT season_id, station_id, host_mascot FROM season_stations',
  );
  const cards = await q<{
    id: number;
    host_mascot: string | null;
    facts: string | null;
    tr: string | null;
    review_status: string;
  }>(
    getPool(),
    `SELECT id, host_mascot, CAST(station_facts AS CHAR) AS facts, CAST(translation_status AS CHAR) AS tr, review_status
       FROM card_templates WHERE station_id IS NOT NULL`,
  );
  return async () => {
    await getPool().query('DELETE FROM station_intro');
    for (const h of houses)
      await getPool().query(
        'UPDATE stations SET house_name_th = ?, house_name_en = ?, house_name_zh = ? WHERE id = ?',
        [h.house_name_th, h.house_name_en, h.house_name_zh, h.id],
      );
    for (const s of seats)
      await getPool().query('UPDATE season_stations SET host_mascot = ? WHERE season_id = ? AND station_id = ?', [
        s.host_mascot,
        s.season_id,
        s.station_id,
      ]);
    for (const c of cards)
      await getPool().query(
        'UPDATE card_templates SET host_mascot = ?, station_facts = ?, translation_status = ?, review_status = ? WHERE id = ?',
        [c.host_mascot, c.facts, c.tr, c.review_status, c.id],
      );
    await getPool().query("UPDATE seasons SET status = 'draft' WHERE status = 'ended'");
  };
}

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
  restoreStations = await snapshotStations();
  restoreContent = await snapshotContent();
  await restoreContent();
});
beforeEach(() => setBangkokTime('10:00'));
afterEach(async () => {
  resetClock();
  await restoreStations();
  await restoreContent();
});
afterAll(async () => {
  await resetStaffData();
  for (const f of uploaded) await rm(f, { force: true });
  await closePool();
});

const INTRO: StationIntro = {
  title: { th: 'ไล่แมลงลงหม้อ', en: 'Bug Swat' },
  tip: { th: 'ผึ้งเป็นเพื่อนเรานะ', en: 'Bees are friends', zh: '蜜蜂是朋友' },
  rules: [
    { img: 'ant', no: false, text: { th: 'ตีมดก่อน' } },
    { img: 'pitcher', no: false, text: { th: 'ให้ตกลงหม้อ' } },
    { img: 'bee', no: true, text: { th: 'ห้ามตีผึ้ง' } },
  ],
};

const read = async (a: Agent, id = 1): Promise<AdminStationContent> =>
  (await a.get(`/api/admin/stations/${id}/content`).expect(200)).body;
const code = (r: { body: { error: { code: string } } }) => r.body.error.code;

async function brief(id: number): Promise<StationBrief> {
  const p = await paidSolo(app);
  await p.agent
    .post('/api/checkins')
    .send({ qr: await stationQr(id) })
    .expect(200);
  return (await p.agent.get(`/api/stations/${id}/brief`).expect(200)).body;
}

describe('station content', () => {
  it('a station nobody edited shows the garden data and no own intro', async () => {
    const staff = await staffAgent(app, 'test_content_read', 'staff');
    const c = await read(staff, 9);
    expect(c).toMatchObject({
      station_id: 9,
      revision: 0,
      updated_at: null,
      game: 'pollinator',
      intro: null,
      house_name: { th: 'กล้วยไม้', en: 'Orchids', zh: '兰花' },
      season: { editable: true, has_card: true },
      preview: { mode: 'medium', plays_per_day: (await settings()).replays_per_day },
    });
    expect(c.facts.th).toHaveLength(3);
    expect(c.facts.th[0]).not.toBe('');
    expect(c.preview.max_atk).toBe(maxAtkByMode((await settings()).atk_table).medium);
    expect(c.preview.params.seconds).toBeGreaterThan(0);
    expect(code(await staff.get('/api/admin/stations/42/content').expect(404))).toBe('STATION_NOT_FOUND');
  });

  it('staff publish texts, pictures, house name, mascot and plant lines, and players get them at once', async () => {
    const staff = await staffAgent(app, 'test_content_write', 'staff');
    expect((await brief(1)).intro).toBeNull();
    const saved = await staff
      .put('/api/admin/stations/1/content')
      .send({
        revision: 0,
        intro: INTRO,
        house_name: { th: 'เรือนพืชกินแมลง', en: '', zh: '食虫植物' },
        mascot: 'bua',
        facts: { th: ['ใบเป็นหม้อดักแมลง', '', 'พบในดินทราย'], en: ['', '', ''], zh: ['', '', ''] },
      })
      .expect(200);
    expect(saved.body).toMatchObject({
      revision: 1,
      intro: INTRO,
      mascot: 'bua',
      house_name: { th: 'เรือนพืชกินแมลง', en: '', zh: '食虫植物' },
      facts: { th: ['ใบเป็นหม้อดักแมลง', 'พบในดินทราย', ''] },
    });

    const b = await brief(1);
    expect(b.intro).toEqual(INTRO);
    expect(b.mascot).toBe('bua');
    expect(b.station.name).toEqual({ th: 'เรือนพืชกินแมลง', zh: '食虫植物' });
    expect(b.station.title).toEqual(INTRO.title);
    expect(b.facts.th).toEqual(['ใบเป็นหม้อดักแมลง', 'พบในดินทราย']);

    const audit = await q<{ target: string; payload: unknown }>(
      getPool(),
      "SELECT target, payload FROM audit_log WHERE action = 'station_content'",
    );
    expect(audit).toHaveLength(1);
    expect(audit[0].target).toBe('station:1');
    const p = json<{ before: { mascot: string; intro: null }; after: { mascot: string; intro: StationIntro } } | null>(
      audit[0].payload,
      null,
    );
    expect(p?.before).toMatchObject({ mascot: 'pruk', intro: null });
    expect(p?.after).toMatchObject({ mascot: 'bua', intro: { title: { th: 'ไล่แมลงลงหม้อ' } } });
  });

  it('only the parts sent change, and going back to the built-in texts clears the own ones', async () => {
    const staff = await staffAgent(app, 'test_content_part', 'staff');
    const before = await read(staff, 2);
    await staff.put('/api/admin/stations/2/content').send({ revision: 0, intro: INTRO }).expect(200);
    const after = await read(staff, 2);
    expect(after).toMatchObject({
      house_name: before.house_name,
      mascot: before.mascot,
      facts: before.facts,
      revision: 1,
    });
    const cleared = await staff.put('/api/admin/stations/2/content').send({ revision: 1, intro: null }).expect(200);
    expect(cleared.body).toMatchObject({ intro: null, revision: 2 });
    expect((await brief(2)).intro).toBeNull();
  });

  it('a save on top of an old page is refused and changes nothing', async () => {
    const a = await staffAgent(app, 'test_content_a', 'staff');
    const b = await staffAgent(app, 'test_content_b', 'admin');
    await a.put('/api/admin/stations/3/content').send({ revision: 0, mascot: 'pruk' }).expect(200);
    const late = await b
      .put('/api/admin/stations/3/content')
      .send({ revision: 0, mascot: 'bua', house_name: { th: 'ชื่ออื่น', en: '', zh: '' } })
      .expect(409);
    expect(code(late)).toBe('CONTENT_CHANGED');
    expect(await read(a, 3)).toMatchObject({ revision: 1, mascot: 'pruk', house_name: { th: 'พฤกษศาสตร์พื้นบ้าน' } });
  });

  it('two saves at the same moment: one wins, the other is told', async () => {
    const a = await staffAgent(app, 'test_content_c', 'staff');
    const r = await Promise.all(
      (['pruk', 'bua'] as const).map((mascot) => a.put('/api/admin/stations/4/content').send({ revision: 0, mascot })),
    );
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
  });

  it('texts over the limit are refused; a longer text that was already there may stay', async () => {
    const staff = await staffAgent(app, 'test_content_limits', 'staff');
    const put = (body: object, id = 5) => staff.put(`/api/admin/stations/${id}/content`).send({ revision: 0, ...body });
    const long = async (body: object) => expect(code(await put(body).expect(400))).toBe('TEXT_TOO_LONG');
    const house = { th: 'ก', en: '', zh: '' };
    await long({ intro: { ...INTRO, title: { th: 'ก'.repeat(21) } } });
    await long({ intro: { ...INTRO, tip: { en: 'a'.repeat(41) } } });
    await long({
      intro: { ...INTRO, rules: [{ img: 'ant', no: false, text: { zh: '虫'.repeat(25) } }, ...INTRO.rules.slice(1)] },
    });
    await long({ house_name: { ...house, th: 'ก'.repeat(31) } });
    await long({ facts: { th: ['ก'.repeat(61), '', ''], en: ['', '', ''], zh: ['', '', ''] } });
    await put({
      intro: {
        title: { th: 'กี่'.repeat(20) },
        tip: { th: 'ก'.repeat(40) },
        rules: [{ img: 'ant', no: false, text: { th: `${'ก'.repeat(23)}{{n}}` } }, ...INTRO.rules.slice(1)],
      },
      house_name: { ...house, th: 'ก'.repeat(30) },
      facts: { th: ['ก'.repeat(60), '', ''], en: ['', '', ''], zh: ['', '', ''] },
    }).expect(200);

    const old = 'ก'.repeat(90);
    await getPool().query('UPDATE card_templates SET station_facts = ? WHERE station_id = 6', [
      JSON.stringify({ th: [old] }),
    ]);
    const kept = await put({ facts: { th: [old, 'บรรทัดใหม่', ''], en: ['', '', ''], zh: ['', '', ''] } }, 6).expect(200);
    expect(kept.body.facts.th).toEqual([old, 'บรรทัดใหม่', '']);
  });

  it('refuses a picture that is not ours, a missing rule, an empty Thai house name and unknown fields', async () => {
    const staff = await staffAgent(app, 'test_content_bad', 'staff');
    const put = (body: object) => staff.put('/api/admin/stations/7/content').send({ revision: 0, ...body });
    const withImg = (img: string) => ({
      intro: { ...INTRO, rules: [{ ...INTRO.rules[0], img }, ...INTRO.rules.slice(1)] },
    });
    for (const img of [
      'https://evil.example/x.png',
      '/uploads/stations/../cards/x.webp',
      '/uploads/cards/x.webp',
      'javascript:alert(1)',
      'coin_that_does_not_exist',
    ])
      expect(code(await put(withImg(img)).expect(400))).toBe('IMAGE_URL');
    await put({ intro: { ...INTRO, rules: INTRO.rules.slice(1) } }).expect(400);
    await put({ intro: { ...INTRO, title: { th: 'เกม {{x}}' } } }).expect(400);
    expect(code(await put({ house_name: { th: '  ', en: 'x', zh: '' } }).expect(400))).toBe('HOUSE_NAME_REQUIRED');
    await put({ mascot: 'nobody' }).expect(400);
    await put({ qr_secret: 'x' }).expect(400);
    await put({}).expect(400);
    expect((await read(staff, 7)).revision).toBe(0);
  });

  it('an ended season keeps its mascot and plant lines, the game texts can still change', async () => {
    const staff = await staffAgent(app, 'test_content_ended', 'staff');
    await getPool().query("UPDATE seasons SET status = 'ended'");
    expect((await read(staff, 8)).season.editable).toBe(false);
    const r = await staff
      .put('/api/admin/stations/8/content')
      .send({ revision: 0, mascot: 'bua', intro: INTRO })
      .expect(409);
    expect(code(r)).toBe('SEASON_ENDED');
    expect((await read(staff, 8)).intro).toBeNull();
    await staff.put('/api/admin/stations/8/content').send({ revision: 0, intro: INTRO }).expect(200);
  });

  it('a changed plant line sends an approved card back for checking, as the card page does', async () => {
    const staff = await staffAgent(app, 'test_content_review', 'staff');
    await getPool().query("UPDATE card_templates SET review_status = 'approved' WHERE station_id = 10");
    const status = async () =>
      (
        await one<{ review_status: string }>(
          getPool(),
          'SELECT review_status FROM card_templates WHERE station_id = 10',
        )
      )?.review_status;
    await staff.put('/api/admin/stations/10/content').send({ revision: 0, intro: INTRO }).expect(200);
    expect(await status()).toBe('approved');
    await staff
      .put('/api/admin/stations/10/content')
      .send({ revision: 1, facts: { th: ['บรรทัดใหม่', '', ''], en: ['', '', ''], zh: ['', '', ''] } })
      .expect(200);
    expect(await status()).toBe('draft');
  });

  it('a damaged row never reaches the player', async () => {
    for (const bad of [{}, [], { title: 'x' }, { title: {}, tip: {}, rules: [{ img: 'x' }] }]) {
      await getPool().query(
        'REPLACE INTO station_intro (station_id, content, revision, updated_at) VALUES (9, ?, 4, NOW(3))',
        [JSON.stringify(bad)],
      );
      expect((await brief(9)).intro).toBeNull();
    }
  });
});

describe('station pictures', () => {
  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64',
  );

  it('an uploaded picture is stored under a name of ours and can be used in a rule', async () => {
    const staff = await staffAgent(app, 'test_content_img', 'staff');
    const up = await staff.post('/api/admin/stations/1/content/images').attach('image', PNG, 'แมลง.png').expect(201);
    expect(up.body.url).toMatch(/^\/uploads\/stations\/s1-[a-f0-9]{16}\.webp$/);
    const file = join(resolve(config().UPLOAD_DIR), 'stations', up.body.url.split('/').pop());
    uploaded.push(file);
    expect(existsSync(file)).toBe(true);
    const intro = { ...INTRO, rules: [{ ...INTRO.rules[0], img: up.body.url }, ...INTRO.rules.slice(1)] };
    await staff.put('/api/admin/stations/1/content').send({ revision: 0, intro }).expect(200);
    expect((await brief(1)).intro?.rules[0].img).toBe(up.body.url);
  });

  it('refuses another file type, a broken picture, a missing file and one that is too big', async () => {
    const staff = await staffAgent(app, 'test_content_img_bad', 'staff');
    const post = () => staff.post('/api/admin/stations/1/content/images');
    expect(code(await post().attach('image', Buffer.from('<svg onload="x"/>'), 'a.png').expect(400))).toBe(
      'IMAGE_INVALID',
    );
    expect(code(await post().attach('image', PNG.subarray(0, 20), 'a.png').expect(400))).toBe('IMAGE_INVALID');
    expect(code(await post().expect(400))).toBe('IMAGE_INVALID');
    const big = Buffer.concat([PNG, Buffer.alloc(Math.ceil(config().UPLOAD_MAX_MB * 1024 * 1024) + 10)]);
    expect(code(await post().attach('image', big, 'a.png').expect(413))).toBe('TOO_LARGE');
    expect(
      code(await staff.post('/api/admin/stations/42/content/images').attach('image', PNG, 'a.png').expect(404)),
    ).toBe('STATION_NOT_FOUND');
  });
});

describe('who is where now', () => {
  it('a player counts at the latest station only, until the check-in runs out', async () => {
    await resetPlayerData();
    const p = await paidSolo(app);
    const other = await paidSolo(app);
    const scan = async (a: Agent, id: number) =>
      a
        .post('/api/checkins')
        .send({ qr: await stationQr(id) })
        .expect(200);
    await scan(p.agent, 2);
    await scan(other.agent, 2);
    expect(await liveByStation(getPool(), now())).toEqual(new Map([[2, 2]]));
    setBangkokTime('10:05');
    await scan(p.agent, 7);
    expect(await liveByStation(getPool(), now())).toEqual(
      new Map([
        [2, 1],
        [7, 1],
      ]),
    );
    const staff = await staffAgent(app, 'test_live', 'staff');
    const rows = (await staff.get('/api/admin/stations').expect(200)).body as { id: number; active_now: number }[];
    expect(rows.filter((r) => r.active_now).map((r) => [r.id, r.active_now])).toEqual([
      [2, 1],
      [7, 1],
    ]);
    setBangkokTime('10:32');
    expect(await liveByStation(getPool(), now())).toEqual(new Map([[7, 1]]));
    setBangkokTime('11:00');
    expect((await liveByStation(getPool(), now())).size).toBe(0);
  });

  it('a refunded ticket is not counted', async () => {
    await resetPlayerData();
    const p = await paidSolo(app);
    await p.agent
      .post('/api/checkins')
      .send({ qr: await stationQr(3) })
      .expect(200);
    await getPool().query("UPDATE runs SET status = 'refunded'");
    expect((await liveByStation(getPool(), now())).size).toBe(0);
  });

  it('a station whose players fall back to the backup game too often is marked, and forcing the backup clears it', async () => {
    await resetPlayerData();
    const p = await paidSolo(app);
    const run = await one<{ id: number; user_id: number }>(getPool(), 'SELECT id, user_id FROM runs LIMIT 1');
    if (!run) throw new Error('no run');
    for (let i = 0; i < 6; i++) {
      const id = await insertPlay({ userId: run.user_id, runId: run.id, stationId: 8 });
      if (i < 2) await getPool().query('UPDATE plays SET is_fallback = 1 WHERE id = ?', [id]);
    }
    expect(p.agent).toBeDefined();
    expect(await cameraIssues(getPool(), await settings(), now())).toEqual(new Map([[8, 33]]));
    const staff = await staffAgent(app, 'test_camera', 'staff');
    const row = async () =>
      ((await staff.get('/api/admin/stations').expect(200)).body as { id: number; camera_pct: number | null }[]).find(
        (r) => r.id === 8,
      );
    expect((await row())?.camera_pct).toBe(33);
    await staff.patch('/api/admin/stations/8').send({ force_fallback: true }).expect(200);
    expect((await row())?.camera_pct).toBeNull();
  });
});
