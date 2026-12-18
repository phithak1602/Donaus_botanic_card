// Phase 2 · map, check-in, station brief, plant signs (03 §3, 04 §3–§5 §10, 07).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Settings } from '@bcq/shared';
import { parseQr } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, getPool, q } from '../src/db';
import { addDays, qrSignature } from '../src/modules/checkins/qr';
import { checkCheckin, validCheckin } from '../src/modules/checkins/service';
import { now, setClockOffsetForTests } from '../src/lib/time';
import { settings } from '../src/settings';
import {
  insertPlay,
  paidSolo,
  resetClock,
  resetPlayerData,
  setBangkokTime,
  signUp,
  snapshotStations,
  stationQr,
  TEST_DAY,
} from './helpers';

const app = createApp();
let restoreStations: () => Promise<void>;
let s: Settings;

beforeAll(async () => {
  await resetPlayerData();
  restoreStations = await snapshotStations();
  s = await settings();
});
beforeEach(() => setBangkokTime('10:00'));
afterEach(async () => {
  resetClock();
  await restoreStations();
});
afterAll(async () => {
  await restoreStations();
  await closePool();
});

const ledger = (userId: number, reason: string) =>
  q<{ delta: number; ref_type: string; ref_id: number; season_id: number }>(
    getPool(),
    'SELECT delta, ref_type, ref_id, season_id FROM gp_ledger WHERE user_id = ? AND reason = ?',
    [userId, reason],
  );

describe('GET /stations', () => {
  it('10 stations of the season with names, games, mascot and plant; cacheable; no session needed', async () => {
    const r = await request(app).get('/api/stations').expect(200);
    expect(r.headers['cache-control']).toMatch(/public, max-age=\d+/);
    expect(r.body).toHaveLength(10);
    const st9 = r.body.find((x: any) => x.id === 9);
    expect(st9).toEqual({
      id: 9,
      name: { th: 'กล้วยไม้', en: 'Orchids', zh: '兰花' },
      lat: 18.88785,
      lng: 98.861904,
      active: true,
      closed_reason: null,
      game: 'pollinator',
      fallback_game: 'fb_orchidmatch',
      force_fallback: false,
      mascot: 'cattleya',
      plant: {
        id: 13,
        name: { th: 'พลูช้าง', en: 'Siamese vanilla', zh: '暹罗香荚兰' },
        scientific: 'Vanilla siamensis',
        art: '/assets/images/card_vanilla_siamensis.webp',
      },
    });
    expect(r.body.map((x: any) => x.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });
});

describe('POST /checkins · station QR', () => {
  it("today's QR → token for 30 min, +20 GP the first time in the run only", async () => {
    const { agent, me, runId } = await paidSolo(app);
    const r = await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(1) })
      .expect(200);
    expect(r.body).toMatchObject({
      kind: 'station',
      station_id: 1,
      plays_left: s.replays_per_day,
      gp_awarded: s.gp_sources.checkin,
    });
    expect(r.body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const ttl = new Date(r.body.expires_at).getTime() - now().getTime();
    expect(Math.abs(ttl - s.checkin_token_minutes * 60000)).toBeLessThan(2000);

    const again = await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(1) })
      .expect(200);
    expect(again.body.gp_awarded).toBe(0);
    expect(again.body.token).not.toBe(r.body.token);
    await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(2) })
      .expect(200);

    const rows = await ledger(me.id, 'checkin');
    expect(rows.map((x) => x.delta)).toEqual([20, 20]);
    expect(rows.every((x) => x.ref_type === 'checkin' && x.season_id === 1)).toBe(true);
    const ci = await q(
      getPool(),
      'SELECT station_id, first_of_run, run_id FROM checkins WHERE user_id = ? ORDER BY id',
      [me.id],
    );
    expect(ci.map((c) => [c.station_id, c.first_of_run, c.run_id])).toEqual([
      [1, 1, runId],
      [1, 0, runId],
      [2, 1, runId],
    ]);
    expect((await agent.get('/api/me/run/current')).body.gp_balance).toBe(40);
  });

  it('a new run gives the check-in GP again (once per station per run)', async () => {
    const { agent, me } = await paidSolo(app);
    await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(3) })
      .expect(200);
    setBangkokTime('09:00', addDays(TEST_DAY, 1));
    await agent.post('/api/orders').send({ kind: 'solo', mode: 'easy', method: 'promptpay', seats: 1 }).expect(201);
    const o = (
      await q(getPool(), "SELECT order_code FROM orders WHERE buyer_user_id = ? AND status = 'pending'", [me.id])
    )[0];
    await request(app)
      .post('/api/webhooks/payment')
      .send({ provider: 'mock', order_code: o.order_code, status: 'paid' })
      .expect(200);
    const r = await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(3) })
      .expect(200);
    expect(r.body.gp_awarded).toBe(20);
    expect((await ledger(me.id, 'checkin')).length).toBe(2);
  });

  it('the fixed QR works on any day; a tampered signature, an old daily code, an unknown station or junk → QR_INVALID', async () => {
    const { agent } = await paidSolo(app);
    const good = await stationQr(1);
    // the same printed code, days later (fixed codes, owner 2026-12-08)
    setBangkokTime('10:00', addDays(TEST_DAY, 30));
    const later = await paidSolo(app);
    await later.agent.post('/api/checkins').send({ qr: good }).expect(200);
    resetClock();

    const flip = good.slice(0, -1) + (good.endsWith('A') ? 'B' : 'A');
    expect((await agent.post('/api/checkins').send({ qr: flip }).expect(400)).body.error).toMatchObject({
      code: 'QR_INVALID',
      details: { reason: 'invalid' },
    });
    // the signature of station 1 does not work for station 2
    expect(
      (
        await agent
          .post('/api/checkins')
          .send({ qr: good.replace('BCQ:S:1:', 'BCQ:S:2:') })
          .expect(400)
      ).body.error.code,
    ).toBe('QR_INVALID');
    // an old daily code (with a date) of the same station
    const sig = good.split(':').pop();
    expect(
      (
        await agent
          .post('/api/checkins')
          .send({ qr: `BCQ:S:1:${TEST_DAY.replace(/-/g, '')}:${sig}` })
          .expect(400)
      ).body.error.code,
    ).toBe('QR_INVALID');
    for (const qr of ['BCQ:S:99:abcdefghijklmnop', 'hello', 'BCQ:X:1']) {
      expect((await agent.post('/api/checkins').send({ qr }).expect(400)).body.error.code).toBe('QR_INVALID');
    }
    await agent.post('/api/checkins').send({}).expect(400);
  });

  it('accepts the code inside a URL (phone camera link)', async () => {
    const { agent } = await paidSolo(app);
    const url = `https://example.test/scan?q=${encodeURIComponent(await stationQr(4))}`;
    expect((await agent.post('/api/checkins').send({ qr: url }).expect(200)).body.station_id).toBe(4);
  });

  it('closed station → 409 STATION_CLOSED with the nearest open station (null without coordinates)', async () => {
    const { agent } = await paidSolo(app);
    await getPool().query('UPDATE stations SET lat = NULL, lng = NULL');
    await getPool().query("UPDATE stations SET active = 0, closed_reason = 'ซ่อมบำรุง' WHERE id = 3");
    const noCoords = await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(3) })
      .expect(409);
    expect(noCoords.body.error).toMatchObject({
      code: 'STATION_CLOSED',
      details: { station_id: 3, nearest_open: null },
    });

    await getPool().query('UPDATE stations SET lat = 18.9000, lng = 98.8600 WHERE id = 3');
    await getPool().query('UPDATE stations SET lat = 18.9100, lng = 98.8600 WHERE id = 2'); // ~1.1 km
    await getPool().query('UPDATE stations SET lat = 18.9010, lng = 98.8600 WHERE id = 7'); // ~110 m
    await getPool().query('UPDATE stations SET lat = 18.9001, lng = 98.8600, active = 0 WHERE id = 8'); // closer but closed
    const r = await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(3) })
      .expect(409);
    expect(r.body.error.details).toEqual({ station_id: 3, nearest_open: 7 });
  });

  it('no run → NO_RUN; after park close → RUN_EXPIRED', async () => {
    const { agent } = await signUp(app);
    expect(
      (
        await agent
          .post('/api/checkins')
          .send({ qr: await stationQr(1) })
          .expect(409)
      ).body.error.code,
    ).toBe('NO_RUN');
    const p = await paidSolo(app);
    setBangkokTime('16:31');
    expect(
      (
        await p.agent
          .post('/api/checkins')
          .send({ qr: await stationQr(1) })
          .expect(409)
      ).body.error.code,
    ).toBe('RUN_EXPIRED');
    await request(app)
      .post('/api/checkins')
      .send({ qr: await stationQr(1) })
      .expect(401);
  });

  it('4th play of the day is refused at check-in (REPLAY_LIMIT), counted per Bangkok day', async () => {
    const { agent, me, runId } = await paidSolo(app);
    await insertPlay({ userId: me.id, runId, stationId: 5 });
    await insertPlay({ userId: me.id, runId, stationId: 5 });
    expect(
      (
        await agent
          .post('/api/checkins')
          .send({ qr: await stationQr(5) })
          .expect(200)
      ).body.plays_left,
    ).toBe(1);
    await insertPlay({ userId: me.id, runId, stationId: 5 });
    const r = await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(5) })
      .expect(409);
    expect(r.body.error).toMatchObject({ code: 'REPLAY_LIMIT', details: { station_id: 5, plays_today: 3 } });
    // other stations are not affected, nor yesterday's plays
    await insertPlay({ userId: me.id, runId, stationId: 6, playDate: addDays(TEST_DAY, -1) });
    await insertPlay({ userId: me.id, runId, stationId: 6, playDate: addDays(TEST_DAY, -1) });
    await insertPlay({ userId: me.id, runId, stationId: 6, playDate: addDays(TEST_DAY, -1) });
    expect(
      (
        await agent
          .post('/api/checkins')
          .send({ qr: await stationQr(6) })
          .expect(200)
      ).body.plays_left,
    ).toBe(3);
  });
});

describe('run progress + check-in token lifetime', () => {
  it('ready for 30 minutes, then locked again; passed / perfect from plays; plays_today per day', async () => {
    const { agent, me, runId } = await paidSolo(app);
    const cur0 = (await agent.get('/api/me/run/current').expect(200)).body.run;
    expect(cur0.stations).toHaveLength(10);
    expect(cur0.stations[0]).toEqual({
      station_id: 1,
      state: 'locked',
      best_step: null,
      plays_today: 0,
      plays_left: 3,
      checkin: null,
    });

    const c = (
      await agent
        .post('/api/checkins')
        .send({ qr: await stationQr(1) })
        .expect(200)
    ).body;
    const at1 = (await agent.get('/api/me/run/current')).body.run.stations[0];
    expect(at1).toMatchObject({ state: 'ready', checkin: { token: c.token, expires_at: c.expires_at } });
    expect(await validCheckin(c.token, { userId: me.id })).toMatchObject({
      run_id: runId,
      station_id: 1,
      user_id: me.id,
      season_id: 1,
      play_mode: 'medium',
    });

    setBangkokTime('10:29');
    expect((await agent.get('/api/me/run/current')).body.run.stations[0].state).toBe('ready');
    expect(await validCheckin(c.token)).not.toBeNull();

    // exactly the expiry instant (the test clock keeps ticking, so set it from the token itself)
    setClockOffsetForTests(new Date(c.expires_at).getTime() - Date.now());
    const at30 = (await agent.get('/api/me/run/current')).body.run.stations[0];
    expect(at30).toMatchObject({ state: 'locked', checkin: null });
    expect(await validCheckin(c.token)).toBeNull();
    expect(await checkCheckin(c.token)).toEqual({ ok: false, reason: 'CHECKIN_EXPIRED' });
    // an offline result may be judged at the time its game started
    expect((await checkCheckin(c.token, { at: new Date(now().getTime() - 60_000) })).ok).toBe(true);

    // plays: step 7 → passed, step 10 → perfect; a voided play does not count as passed
    await insertPlay({ userId: me.id, runId, stationId: 1, step: 7 });
    await insertPlay({ userId: me.id, runId, stationId: 2, step: 10 });
    await insertPlay({ userId: me.id, runId, stationId: 3, step: 10, reviewStatus: 'voided' });
    const st = (await agent.get('/api/me/run/current')).body.run.stations;
    expect(st[0]).toMatchObject({ state: 'passed', best_step: 7, plays_today: 1, plays_left: 2 });
    expect(st[1]).toMatchObject({ state: 'perfect', best_step: 10 });
    expect(st[2]).toMatchObject({ state: 'locked', best_step: null, plays_today: 1, plays_left: 2 });
  });

  it('validCheckin: unknown / malformed token, another user, run past park close', async () => {
    const a = await paidSolo(app);
    const b = await paidSolo(app);
    const c = (
      await a.agent
        .post('/api/checkins')
        .send({ qr: await stationQr(2) })
        .expect(200)
    ).body;
    expect(await validCheckin('x'.repeat(43))).toBeNull();
    expect(await validCheckin('not a token')).toBeNull();
    expect(await checkCheckin(c.token, { userId: b.me.id })).toEqual({ ok: false, reason: 'WRONG_USER' });
    const beforeExpiry = new Date(new Date(c.expires_at).getTime() - 1);
    setBangkokTime('16:20');
    expect(await validCheckin(c.token)).toBeNull(); // the token ran out at 10:30
    expect(await checkCheckin(c.token, { at: beforeExpiry })).toMatchObject({ ok: true });
    setBangkokTime('16:30');
    expect(await checkCheckin(c.token, { at: beforeExpiry })).toEqual({ ok: false, reason: 'RUN_EXPIRED' });
  });
});

describe('plant signs', () => {
  it('first scan of a plant in the season +5 GP once; GET /signs shows the latest scan', async () => {
    const { agent, me } = await paidSolo(app);
    const first = await agent.post('/api/checkins').send({ qr: 'BCQ:P:9' }).expect(200);
    expect(first.body).toEqual({ kind: 'sign', plant_id: 9, first_time: true, gp_awarded: s.gp_sources.scan });
    const v1 = (await agent.get('/api/signs/9').expect(200)).body;
    expect(v1).toMatchObject({
      plant_id: 9,
      scanned_before: false,
      gp_awarded: 5,
      station_id: null,
      scanned: true,
      signs_scanned: 1,
    });
    expect(v1.signs_total).toBeGreaterThanOrEqual(25);
    expect(v1.card).toMatchObject({
      kind: 'knowledge',
      tier: 'common',
      sci: 'Phanera aureifolia',
      no: 'K4/09',
      cardName: 'ใบสีทอง',
      status: 'EN',
    });

    const again = await agent.post('/api/checkins').send({ qr: 'BCQ:P:9' }).expect(200);
    expect(again.body).toMatchObject({ first_time: false, gp_awarded: 0 });
    expect((await agent.get('/api/signs/9')).body).toMatchObject({ scanned_before: true, gp_awarded: 0 });
    expect((await ledger(me.id, 'scan')).map((x) => [x.delta, x.ref_type, x.ref_id])).toEqual([[5, 'sign', 9]]);

    // a station plant sign knows its station; English via ?lang
    const en = (await agent.get('/api/signs/25?lang=en').expect(200)).body;
    expect(en).toMatchObject({ station_id: 1, scanned: false, scanned_before: false, gp_awarded: 0 });
    expect(en.card.cardName).toBe('Tropical pitcher plant');
    expect((await agent.get('/api/signs/999')).status).toBe(404);
  });

  it('unknown plant → QR_INVALID; without a run → NO_RUN', async () => {
    const { agent } = await paidSolo(app);
    expect((await agent.post('/api/checkins').send({ qr: 'BCQ:P:999' }).expect(400)).body.error.code).toBe(
      'QR_INVALID',
    );
    const lone = await signUp(app);
    expect((await lone.agent.post('/api/checkins').send({ qr: 'BCQ:P:9' }).expect(409)).body.error.code).toBe('NO_RUN');
  });
});

describe('GET /stations/:id/brief', () => {
  it('station, shadow card, facts, mascot, difficulty of the run mode, plant content, progress', async () => {
    const { agent } = await paidSolo(app, { mode: 'hard' });
    const b = (await agent.get('/api/stations/9/brief').expect(200)).body;
    expect(b.station).toMatchObject({ id: 9, game: 'pollinator', fallback_game: 'fb_orchidmatch' });
    expect(b.mode).toBe('hard');
    expect(b.params).toEqual(s.difficulty.pollinator.hard);
    expect(b.fallback_params).toEqual(s.difficulty.fb_orchidmatch.hard);
    expect(b.mascot).toBe('cattleya');
    expect(b.card).toMatchObject({
      kind: 'hero',
      tier: 'seedling',
      atk: null,
      step: null,
      no: 'No.09/10',
      sci: 'Vanilla siamensis',
      element: 'forest',
    });
    expect(b.facts.th).toHaveLength(3);
    expect(b.facts.en).toHaveLength(3);
    expect(b.facts.zh).toHaveLength(3);
    expect(Object.keys(b.plant).sort()).toEqual(['en', 'th', 'zh']);
    expect(b.plant.th).toMatchObject({
      plantId: 13,
      name: 'พลูช้าง',
      scientific: 'Vanilla siamensis',
      element: 'forest',
      facts: b.facts.th,
    });
    expect(b.plant.en.name).toBe('Siamese vanilla');
    expect(b.progress).toEqual({
      station_id: 9,
      state: 'locked',
      best_step: null,
      plays_today: 0,
      plays_left: 3,
      checkin: null,
    });

    // station without station_facts: the front fact stands in
    const b1 = (await agent.get('/api/stations/1/brief').expect(200)).body;
    expect(b1.facts.th).toHaveLength(1);
    expect(b1.params).toEqual(s.difficulty.pitcher.hard);
    expect(b1.fallback_params).toEqual(s.difficulty.fb_quiz.hard);
  });

  it('fb_quiz fallback gets the season bonus-question bank, station card first (05 row 73)', async () => {
    const { agent } = await paidSolo(app);
    const q = (n: number) =>
      JSON.stringify({
        th: { q: `คำถาม ${n}`, choices: ['ก', 'ข', 'ค', 'ง'] },
        en: { q: `Q${n}`, choices: ['a', 'b', 'c', 'd'] },
        answer: n % 4,
      });
    const [[tpl1]] = await getPool().query<any[]>(
      "SELECT id FROM card_templates WHERE station_id = 1 AND kind = 'hero' ORDER BY id LIMIT 1",
    );
    const [others] = await getPool().query<any[]>('SELECT id FROM card_templates WHERE id <> ? ORDER BY id LIMIT 2', [
      tpl1.id,
    ]);
    const backup = await getPool().query<any[]>('SELECT id, quiz FROM card_templates');
    try {
      await getPool().query('UPDATE card_templates SET quiz = ? WHERE id = ?', [q(1), tpl1.id]);
      for (const [i, o] of others.entries())
        await getPool().query('UPDATE card_templates SET quiz = ? WHERE id = ?', [q(i + 2), o.id]);
      const b = (await agent.get('/api/stations/1/brief').expect(200)).body; // station 1 falls back to fb_quiz
      expect(b.plant.th.quiz.map((x: any) => x.q)).toEqual(['คำถาม 1', 'คำถาม 2', 'คำถาม 3']);
      expect(b.plant.zh.quiz[0]).toMatchObject({ q: 'Q1', answer: 1 }); // zh falls back through the language order (en)
      const b9 = (await agent.get('/api/stations/9/brief').expect(200)).body; // not fb_quiz: no answers sent
      expect(b9.plant.th.quiz).toBeUndefined();
    } finally {
      for (const r of backup[0])
        await getPool().query('UPDATE card_templates SET quiz = ? WHERE id = ?', [
          r.quiz == null ? null : typeof r.quiz === 'string' ? r.quiz : JSON.stringify(r.quiz),
          r.id,
        ]);
    }
  });

  it('404 STATION_NOT_FOUND, 409 STATION_CLOSED, NO_RUN, 401 without session', async () => {
    const { agent } = await paidSolo(app);
    expect((await agent.get('/api/stations/99/brief').expect(404)).body.error.code).toBe('STATION_NOT_FOUND');
    await getPool().query('UPDATE stations SET active = 0 WHERE id = 4');
    expect((await agent.get('/api/stations/4/brief').expect(409)).body.error.code).toBe('STATION_CLOSED');
    const lone = await signUp(app);
    expect((await lone.agent.get('/api/stations/9/brief').expect(409)).body.error.code).toBe('NO_RUN');
    await request(app).get('/api/stations/9/brief').expect(401);
  });
});

describe('station QR', () => {
  it('is fixed: the signature depends on the station and its secret only', () => {
    expect(qrSignature('k', 1)).toBe(qrSignature('k', 1));
    expect(qrSignature('k', 1)).not.toBe(qrSignature('k', 2));
    expect(qrSignature('k', 1)).not.toBe(qrSignature('k2', 1));
    expect(parseQr(`BCQ:S:1:${qrSignature('k', 1)}`)).toEqual({
      kind: 'station',
      stationId: 1,
      sig: qrSignature('k', 1),
    });
  });
});

describe('GET /checkins/mock-qr (Scanner mock scan buttons)', () => {
  it("mock SMS + not production: today's code of every open station, accepted by POST /checkins", async () => {
    const { agent } = await paidSolo(app);
    await request(app).get('/api/checkins/mock-qr').expect(401);
    const r = (await agent.get('/api/checkins/mock-qr').expect(200)).body;
    const open = await q<{ id: number }>(getPool(), 'SELECT id FROM stations WHERE active = 1 ORDER BY id');
    expect(r.stations.map((x: any) => x.id)).toEqual(open.map((x) => Number(x.id)));
    expect(r.stations[0].qr).toBe(await stationQr(r.stations[0].id));
    const c = await agent.post('/api/checkins').send({ qr: r.stations[0].qr }).expect(200);
    expect(c.body).toMatchObject({ kind: 'station', station_id: r.stations[0].id });
  });

  it('does not exist in production', async () => {
    const { config, loadConfig, setConfigForTests } = await import('../src/config');
    const original = config();
    const { agent } = await signUp(app);
    try {
      setConfigForTests({ ...loadConfig(process.env), NODE_ENV: 'production' });
      expect((await agent.get('/api/checkins/mock-qr').expect(404)).body.error.code).toBe('NOT_FOUND');
    } finally {
      setConfigForTests(original);
    }
  });

  it('development: the mock scans answer', async () => {
    const { config, loadConfig, setConfigForTests } = await import('../src/config');
    const original = config();
    const { agent } = await paidSolo(app);
    try {
      setConfigForTests({ ...loadConfig(process.env), NODE_ENV: 'development' });
      await agent.get('/api/checkins/mock-qr').expect(200);
    } finally {
      setConfigForTests(original);
    }
  });
});

describe('play zone at station check-in (settings.play_zone, migration 015)', () => {
  const INSIDE = { lat: 18.88735, lng: 98.86197, accuracy: 12 };
  const OUTSIDE = { lat: 18.8955, lng: 98.8611, accuracy: 10 };
  const setZone = async (on: boolean) => {
    const { reloadSettings } = await import('../src/settings');
    await getPool().query(
      "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.enabled', JSON_EXTRACT(?, '$')) WHERE setting_key = 'play_zone'",
      [on ? 'true' : 'false'],
    );
    await reloadSettings();
  };
  afterEach(() => setZone(false));

  it('inside the greenhouse complex: checked in', async () => {
    await setZone(true);
    const { agent } = await paidSolo(app);
    const r = await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(2), ...INSIDE })
      .expect(200);
    expect(r.body).toMatchObject({ kind: 'station', station_id: 2 });
  });

  it('just past the edge but inside the 30 m margin: checked in', async () => {
    await setZone(true);
    const { agent } = await paidSolo(app);
    const south = 18.886315 - 20 / 111_320;
    await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(3), lat: south, lng: 98.862, accuracy: null })
      .expect(200);
  });

  it('40 m past the edge with no accuracy is outside the 30 m margin: 403 OUT_OF_ZONE', async () => {
    await setZone(true);
    const { agent } = await paidSolo(app);
    const south = 18.886315 - 40 / 111_320;
    const r = await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(3), lat: south, lng: 98.862, accuracy: null })
      .expect(403);
    expect(r.body.error.code).toBe('OUT_OF_ZONE');
    expect(r.body.error.details.allowed_m).toBe(30);
  });

  it('outside: 403 OUT_OF_ZONE with the distance, no check-in and no GP', async () => {
    await setZone(true);
    const { agent, runId } = await paidSolo(app);
    const r = await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(2), ...OUTSIDE })
      .expect(403);
    expect(r.body.error.code).toBe('OUT_OF_ZONE');
    expect(r.body.error.details.distance_m).toBeGreaterThan(700);
    expect(r.body.error.details.allowed_m).toBe(40);
    const rows = await q<{ n: number }>(getPool(), 'SELECT COUNT(*) AS n FROM checkins WHERE run_id = ?', [runId]);
    expect(Number(rows[0]?.n)).toBe(0);
  });

  it('no position: 400 LOCATION_REQUIRED', async () => {
    await setZone(true);
    const { agent } = await paidSolo(app);
    const r = await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(2) })
      .expect(400);
    expect(r.body.error.code).toBe('LOCATION_REQUIRED');
    const n = await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(2), lat: null, lng: null, accuracy: null })
      .expect(400);
    expect(n.body.error.code).toBe('LOCATION_REQUIRED');
  });

  it('a bad QR is still QR_INVALID, and plant signs need no position', async () => {
    await setZone(true);
    const { agent } = await paidSolo(app);
    expect((await agent.post('/api/checkins').send({ qr: 'BCQ:S:2:nope' }).expect(400)).body.error.code).toBe(
      'QR_INVALID',
    );
    const sign = await agent.post('/api/checkins').send({ qr: 'BCQ:P:9' }).expect(200);
    expect(sign.body).toMatchObject({ kind: 'sign', plant_id: 9 });
  });

  it('zone switched off: no position needed', async () => {
    await setZone(false);
    const { agent } = await paidSolo(app);
    await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(2) })
      .expect(200);
    await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(3), ...OUTSIDE })
      .expect(200);
  });

  it('rejects a position that is not a coordinate', async () => {
    await setZone(true);
    const { agent } = await paidSolo(app);
    const r = await agent
      .post('/api/checkins')
      .send({ qr: await stationQr(2), lat: 200, lng: 98.86, accuracy: 5 })
      .expect(400);
    expect(r.body.error.code).toBe('VALIDATION');
  });

  it('public settings carry the zone', async () => {
    await setZone(true);
    const r = await request(app).get('/api/settings/public').expect(200);
    expect(r.body.play_zone).toEqual({
      enabled: true,
      south: 18.886315,
      west: 98.8611,
      north: 18.888385,
      east: 98.86285,
      margin_m: 30,
    });
  });
});
