// Phase 4 · explorer spots + POST /explore/:spotId/plays (04 §3 §5), GET /me/runs/:id/summary (RunComplete),
// share images (GET /share/card/:id.png, /share/run/:id.png) and share pages.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import type { Settings } from '@bcq/shared';
import { atkFor, exploreGp, gpToBaht, runScoreCap } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, getPool, one, q } from '../src/db';
import { now } from '../src/lib/time';
import { settings } from '../src/settings';
import { GPS_TOLERANCE_M } from '../src/modules/explore/service';
import { clearShareCache } from '../src/modules/share/service';
import {
  checkinToken,
  insertUser,
  ledgerSum,
  paidSolo,
  pinnedFallback,
  playBody,
  resetClock,
  resetPlayerData,
  setBangkokTime,
  signUp,
} from './helpers';

const app = createApp();
let s: Settings;
let spotBackup: { id: number; lat: number | null; lng: number | null; radius_m: number; active: number }[] = [];

// E1 (spot 1, หญ้าต้น) gets coordinates for the tests; E2 (spot 2) keeps NULL coordinates like the seed
const E1 = { lat: 18.7615, lng: 98.9312 };
/** a point `m` metres north of E1 (1° latitude ≈ 111,195 m) */
const north = (m: number) => ({ lat: E1.lat + m / 111_195, lng: E1.lng });

let seq = 0;
function exploreBody(
  shots: number[],
  o: {
    lat?: number | null;
    lng?: number | null;
    accuracy?: number | null;
    client_play_id?: string;
    game_type?: string;
    duration_ms?: number;
  } = {},
) {
  seq += 1;
  const pos = north(5);
  return {
    game_type: o.game_type ?? 'explorer_lens',
    raw: { rawScore: shots.reduce((n, x) => n + x, 0), durationMs: o.duration_ms ?? 20_000, extra: { shots } },
    duration_ms: o.duration_ms ?? 20_000,
    events_digest: { taps: 3, maxTapsPerSecond: 1 },
    client_started_at: new Date(now().getTime() - 30_000).toISOString(),
    client_play_id: o.client_play_id ?? `test-explore-${Date.now().toString(36)}-${seq}`,
    lat: o.lat === undefined ? pos.lat : o.lat,
    lng: o.lng === undefined ? pos.lng : o.lng,
    accuracy: o.accuracy === undefined ? 10 : o.accuracy,
  };
}
const ledger = (userId: number, reason: string) =>
  q<{ delta: number; ref_type: string; ref_id: number }>(
    getPool(),
    'SELECT delta, ref_type, ref_id FROM gp_ledger WHERE user_id = ? AND reason = ? ORDER BY id',
    [userId, reason],
  );

beforeAll(async () => {
  await resetPlayerData();
  s = await settings();
  spotBackup = await q(getPool(), 'SELECT id, lat, lng, radius_m, active FROM explore_spots');
  await getPool().query('UPDATE explore_spots SET lat = ?, lng = ?, radius_m = 25, active = 1 WHERE id = 1', [
    E1.lat,
    E1.lng,
  ]);
  await getPool().query('UPDATE explore_spots SET lat = NULL, lng = NULL, active = 1 WHERE id = 2');
});
beforeEach(() => setBangkokTime('10:00'));
afterEach(() => resetClock());
afterAll(async () => {
  for (const r of spotBackup) {
    await getPool().query('UPDATE explore_spots SET lat = ?, lng = ?, radius_m = ?, active = ? WHERE id = ?', [
      r.lat,
      r.lng,
      r.radius_m,
      r.active,
      r.id,
    ]);
  }
  await closePool();
});

describe('GET /explore/spots', () => {
  it('lists the active spots of the run season with the found flag of this player', async () => {
    const { agent } = await paidSolo(app);
    const r = await agent.get('/api/explore/spots').expect(200);
    expect(r.body.map((x: any) => x.code)).toEqual(['E1', 'E2', 'E3']);
    expect(r.body[0]).toMatchObject({
      id: 1,
      code: 'E1',
      template_id: 3,
      lat: E1.lat,
      lng: E1.lng,
      radius_m: 25,
      found: false,
      card_id: null,
      plays_today: 0,
      plays_left: s.replays_per_day,
    });
    expect(r.body[0].name.th).toBe('หญ้าต้น');
    expect(r.body[1]).toMatchObject({ code: 'E2', lat: null, lng: null, found: false });

    const play = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 0.7]))
      .expect(200);
    const after = (await agent.get('/api/explore/spots').expect(200)).body;
    expect(after[0]).toMatchObject({
      found: true,
      card_id: play.body.card_id,
      best_step: 9,
      atk: 1750,
      tier: 'epic',
      plays_today: 1,
      plays_left: s.replays_per_day - 1,
    });
    expect(after[1].found).toBe(false);
  });

  it('a spot made inactive disappears; needs a player session', async () => {
    const { agent } = await paidSolo(app);
    await getPool().query('UPDATE explore_spots SET active = 0 WHERE id = 3');
    try {
      const r = await agent.get('/api/explore/spots').expect(200);
      expect(r.body.map((x: any) => x.code)).toEqual(['E1', 'E2']);
      await agent
        .post('/api/explore/3/plays')
        .send(exploreBody([1, 1, 1]))
        .expect(404);
    } finally {
      await getPool().query('UPDATE explore_spots SET active = 1 WHERE id = 3');
    }
    await request(app).get('/api/explore/spots').expect(401);
  });
});

describe('POST /explore/:spotId/plays', () => {
  it('inside the radius: step = mean of the 3 shots → ATK of the mode row → tier; GP = ATK ÷ 20 in the ledger; explorer card', async () => {
    const { agent, me, runId } = await paidSolo(app);
    const r = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 0.8, 0.9]))
      .expect(200);
    const atk = atkFor(9, 'medium', s.atk_table);
    const gp = exploreGp(atk, s.gp_sources);
    expect(gp).toBe(87);
    expect(r.body).toMatchObject({
      station_id: null,
      spot_id: 1,
      spot_code: 'E1',
      step: 9,
      atk,
      tier: 'epic',
      upgraded: true,
      previous_step: null,
      gp_awarded: gp,
      gp_balance: gp,
      plays_left: s.replays_per_day - 1,
      run_completed: false,
      run_just_completed: false,
      bonuses: [],
      flagged: false,
    });
    expect(r.body.distance_m).toBeGreaterThanOrEqual(4);
    expect(r.body.distance_m).toBeLessThanOrEqual(6);
    expect(r.body.card).toMatchObject({ kind: 'explorer', tier: 'epic', atk, step: 9, templateId: 3, no: 'E1/03' });
    expect(r.body.card.serial).toMatch(/^BCQ27-E1-\d{6}$/);
    const play = await one(getPool(), 'SELECT * FROM plays WHERE id = ?', [r.body.play_id]);
    expect(play).toMatchObject({
      user_id: me.id,
      run_id: runId,
      station_id: null,
      spot_id: 1,
      checkin_id: null,
      game_type: 'explorer_lens',
      step: 9,
      atk,
      gp_awarded: gp,
    });
    expect((await ledger(me.id, 'explore')).map((x) => [x.delta, x.ref_type, x.ref_id])).toEqual([
      [gp, 'play', r.body.play_id],
    ]);
    const run = await one(getPool(), 'SELECT run_score FROM runs WHERE id = ?', [runId]);
    expect(run?.run_score).toBe(atk);
    expect(await ledgerSum(me.id)).toBe(gp);
  });

  it('GP history names the plant of an explorer play and of a plant-sign scan, in the request language', async () => {
    const { agent } = await paidSolo(app);
    const r = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 0.8, 0.9]))
      .expect(200);
    await agent.post('/api/checkins').send({ qr: 'BCQ:P:9' }).expect(200); // sign of plant 9
    const row = (items: any[], reason: string) => items.find((x) => x.reason === reason);
    const th = (await agent.get('/api/me/gp-ledger?lang=th').expect(200)).body.items;
    expect(row(th, 'explore')).toMatchObject({ ref: { type: 'play', id: r.body.play_id }, detail: { plant: 'หญ้าต้น' } });
    expect(row(th, 'scan')).toMatchObject({ ref: { type: 'sign', id: 9 }, detail: { plant: 'ใบสีทอง' } });
    const en = (await agent.get('/api/me/gp-ledger?lang=en').expect(200)).body.items;
    expect(row(en, 'explore').detail).toEqual({ plant: 'Grass tree' });
    expect(row(en, 'scan').detail).toEqual({ plant: 'Golden-leaved bauhinia' });
    const zh = (await agent.get('/api/me/gp-ledger?lang=zh').expect(200)).body.items;
    expect(row(zh, 'explore').detail).toEqual({ plant: '黄脂木' });
    // station plays keep the station number
    expect(th.filter((x: any) => x.reason === 'checkin').every((x: any) => typeof x.detail?.station === 'number')).toBe(
      true,
    );
  });

  it(`too far → 409 TOO_FAR; the allowed distance is radius + accuracy (≤100) + ${GPS_TOLERANCE_M} m`, async () => {
    const { agent, me } = await paidSolo(app);
    const far = north(500);
    const r = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1], { ...far, accuracy: 20 }))
      .expect(409);
    expect(r.body.error.code).toBe('TOO_FAR');
    expect(r.body.error.details).toMatchObject({ allowed_m: 25 + 20 + GPS_TOLERANCE_M });
    expect(r.body.error.details.distance_m).toBeGreaterThan(490);
    // 100 m away with a 60 m accuracy circle: 25 + 60 + 30 = 115 → accepted
    await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1], { ...north(100), accuracy: 60 }))
      .expect(200);
    // a huge accuracy circle does not stretch the check beyond 25 + 100 + 30
    const loose = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1], { ...north(170), accuracy: 5000 }))
      .expect(409);
    expect(loose.body.error.details.allowed_m).toBe(25 + 100 + GPS_TOLERANCE_M);
    expect((await ledger(me.id, 'explore')).length).toBe(1);
  });

  it('no position for a spot with coordinates → 400 GPS_REQUIRED; a spot without coordinates cannot be checked → accepted', async () => {
    const { agent } = await paidSolo(app);
    const r = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1], { lat: null, lng: null, accuracy: null }))
      .expect(400);
    expect(r.body.error.code).toBe('GPS_REQUIRED');
    const ok = await agent
      .post('/api/explore/2/plays')
      .send(exploreBody([0.5, 0.5, 0.5], { lat: null, lng: null, accuracy: null }))
      .expect(200);
    expect(ok.body).toMatchObject({
      spot_id: 2,
      spot_code: 'E2',
      step: 5,
      atk: 750,
      tier: 'common',
      gp_awarded: 37,
      distance_m: null,
    });
    expect(ok.body.card).toMatchObject({ kind: 'explorer', templateId: 20, no: 'E2/03' });
  });

  it('better replay pays only the difference, a lower one keeps the card and pays 0, then REPLAY_LIMIT', async () => {
    const { agent, me } = await paidSolo(app);
    const a = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([0.5, 0.5, 0.5]))
      .expect(200);
    expect(a.body).toMatchObject({ step: 5, atk: 750, gp_awarded: 37 });
    const b = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1]))
      .expect(200);
    expect(b.body).toMatchObject({
      step: 10,
      atk: 2000,
      tier: 'legend',
      gp_awarded: 100 - 37,
      previous_step: 5,
      upgraded: true,
      plays_left: 1,
    });
    const c = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([0.1, 0.1, 0.1]))
      .expect(200);
    expect(c.body).toMatchObject({ step: 1, gp_awarded: 0, upgraded: false, plays_left: 0 });
    expect(c.body.card).toMatchObject({ atk: 2000, step: 10, tier: 'legend' });
    const d = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1]))
      .expect(409);
    expect(d.body.error).toMatchObject({ code: 'REPLAY_LIMIT', details: { spot_id: 1, plays_today: 3 } });
    expect((await ledger(me.id, 'explore')).map((x) => x.delta)).toEqual([37, 63]);
    expect(await ledgerSum(me.id)).toBe(100);
  });

  it('GP per card is capped at explore_cap (hard step 10: 2,500 ÷ 20 = 125 → 100); 3 spots stay within 3 × cap', async () => {
    const { agent, me } = await paidSolo(app, { mode: 'hard' });
    const r = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1]))
      .expect(200);
    expect(r.body).toMatchObject({ atk: 2500, gp_awarded: s.gp_sources.explore_cap });
    await agent
      .post('/api/explore/2/plays')
      .send(exploreBody([1, 1, 1], { lat: null, lng: null }))
      .expect(200);
    await agent
      .post('/api/explore/3/plays')
      .send(exploreBody([1, 1, 1], { lat: null, lng: null }))
      .expect(200);
    expect((await ledger(me.id, 'explore')).reduce((n, x) => n + x.delta, 0)).toBe(3 * s.gp_sources.explore_cap);
    // run score: 3 explorer cards × 2,500
    const run = await one(getPool(), 'SELECT run_score FROM runs WHERE user_id = ?', [me.id]);
    expect(run?.run_score).toBe(7500);
  });

  it('the same client_play_id again → the same result, counted once; reused at another spot → 409', async () => {
    const { agent, me } = await paidSolo(app);
    const body = exploreBody([0.9, 0.9, 0.9], { client_play_id: 'explore-dup-0001' });
    const [a, b] = await Promise.all([
      agent.post('/api/explore/1/plays').send(body),
      agent.post('/api/explore/1/plays').send(body),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(b.body.play_id).toBe(a.body.play_id);
    expect(b.body.gp_awarded).toBe(a.body.gp_awarded);
    const c = await agent.post('/api/explore/1/plays').send(body).expect(200);
    expect(c.body.play_id).toBe(a.body.play_id);
    expect((await ledger(me.id, 'explore')).length).toBe(1);
    const other = await agent
      .post('/api/explore/2/plays')
      .send({ ...body, lat: null, lng: null })
      .expect(409);
    expect(other.body.error.code).toBe('CLIENT_PLAY_ID_REUSED');
  });

  it('no run → 409 NO_RUN; after park close → 409 RUN_EXPIRED; wrong game → 400 GAME_MISMATCH; unknown spot → 404', async () => {
    const { agent } = await signUp(app);
    const r = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1]))
      .expect(409);
    expect(r.body.error.code).toBe('NO_RUN');

    const p = await paidSolo(app);
    const g = await p.agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1], { game_type: 'pitcher' }))
      .expect(400);
    expect(g.body.error.code).toBe('GAME_MISMATCH');
    const u = await p.agent
      .post('/api/explore/999/plays')
      .send(exploreBody([1, 1, 1]))
      .expect(404);
    expect(u.body.error.code).toBe('SPOT_NOT_FOUND');
    await p.agent
      .post('/api/explore/1/plays')
      .send({ ...exploreBody([1, 1, 1]), lat: 200 })
      .expect(400);

    setBangkokTime('17:00');
    const x = await p.agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1]))
      .expect(409);
    expect(x.body.error.code).toBe('RUN_EXPIRED');
  });

  it('a result that looks impossible is flagged but keeps the card and the GP', async () => {
    const { agent } = await paidSolo(app);
    const r = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1], { duration_ms: 1000 }))
      .expect(200);
    expect(r.body).toMatchObject({ flagged: true, flag_reason: 'too_fast', gp_awarded: 100 });
    const play = await one(getPool(), 'SELECT review_status FROM plays WHERE id = ?', [r.body.play_id]);
    expect(play?.review_status).toBe('pending');
  });
});

describe('GET /me/runs/:id/summary', () => {
  it('complete run + an explorer card: stations, steps, ATK, run score, bonuses, GP of the run, balance → baht', async () => {
    const { agent, me, runId } = await paidSolo(app);
    for (let st = 1; st <= 10; st++) {
      const token = await checkinToken(agent, st);
      const fb = await pinnedFallback(st, 10);
      await agent
        .post('/api/plays')
        .send(playBody(token, fb.game, fb.raw, { is_fallback: true, duration_ms: 60_000 }))
        .expect(200);
    }
    const ex = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 0.8, 0.9]))
      .expect(200);
    const sum = (await agent.get(`/api/me/runs/${runId}/summary`).expect(200)).body;
    const explorerAtk = atkFor(9, 'medium', s.atk_table);
    expect(sum).toMatchObject({
      stations_passed: 10,
      stations_total: 10,
      perfect_stations: 10,
      step_sum: 100,
      total_atk: 18000 + explorerAtk,
      run_score: 18000 + explorerAtk,
      run_score_cap: runScoreCap('medium', s.atk_table),
      mode: 'medium',
      cards_in_run: 11,
    });
    expect(sum.run).toMatchObject({ id: runId, status: 'completed', stations_done: 10, season_id: 1 });
    expect(sum.run.completed_at).not.toBeNull();
    expect(sum.stations).toHaveLength(10);
    expect(sum.stations[5]).toMatchObject({
      station_id: 6,
      passed: true,
      best_step: 10,
      atk: null,
      tier: 'heritage',
      plays: 1,
      gp: 200,
    });
    expect(sum.stations[0]).toMatchObject({ station_id: 1, passed: true, best_step: 10, atk: 2000, tier: 'legend' });
    expect(sum.explorer.map((x: any) => [x.code, x.found_in_run])).toEqual([
      ['E1', true],
      ['E2', false],
      ['E3', false],
    ]);
    expect(sum.explorer[0]).toMatchObject({ best_step: 9, atk: explorerAtk, tier: 'epic', gp: ex.body.gp_awarded });
    expect(sum.bonuses).toEqual([
      { kind: 'complete_bonus', gp: s.gp_sources.complete_bonus, awarded: true },
      { kind: 'perfect_bonus', gp: s.gp_sources.perfect_bonus, awarded: true },
      { kind: 'set_bonus', gp: s.gp_sources.set_bonus, awarded: false },
    ]);
    expect(sum.gp.by_reason).toEqual({
      checkin: 200,
      play: 2000,
      explore: ex.body.gp_awarded,
      complete_bonus: 200,
      perfect_bonus: 300,
    });
    expect(sum.gp.total).toBe(200 + 2000 + ex.body.gp_awarded + 500);
    expect(sum.gp_balance).toBe(await ledgerSum(me.id));
    expect(sum.discount_baht).toBe(gpToBaht(sum.gp_balance, s.gp_rate));
    expect(Number.isInteger(sum.rank_today)).toBe(true);
    expect(sum.share.image).toMatch(new RegExp(`/api/share/run/${runId}\\.png$`));
    expect(sum.share.page).toMatch(new RegExp(`/api/share/run/${runId}$`));

    // another player's run is not visible
    const other = await paidSolo(app);
    await other.agent.get(`/api/me/runs/${runId}/summary`).expect(404);
  });

  it('works for a run in progress; today’s rank follows the run score (ties → completed first), flagged runs have none', async () => {
    const a = await paidSolo(app);
    const b = await paidSolo(app);
    await a.agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1]))
      .expect(200); // 2,000
    await b.agent
      .post('/api/explore/1/plays')
      .send(exploreBody([0.5, 0.5, 0.5]))
      .expect(200); // 750
    const sa = (await a.agent.get(`/api/me/runs/${a.runId}/summary`).expect(200)).body;
    const sb = (await b.agent.get(`/api/me/runs/${b.runId}/summary`).expect(200)).body;
    expect(sa).toMatchObject({ stations_passed: 0, step_sum: 0, total_atk: 2000, run_score: 2000 });
    expect(sa.bonuses.every((x: any) => !x.awarded)).toBe(true);
    expect(sa.gp).toEqual({ total: 100, by_reason: { explore: 100 } });
    expect(sb.rank_today).toBeGreaterThan(sa.rank_today);

    const c = await paidSolo(app);
    await c.agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1], { duration_ms: 500 }))
      .expect(200);
    expect((await c.agent.get(`/api/me/runs/${c.runId}/summary`).expect(200)).body.rank_today).toBeNull();
  });
});

describe('share images and pages', () => {
  beforeEach(() => clearShareCache());

  it('card PNG: 1200×630 image/png for an existing card (cached on the second call); 404 otherwise', async () => {
    const { agent } = await paidSolo(app);
    const play = await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1]))
      .expect(200);
    const id = play.body.card_id;
    const r = await request(app).get(`/api/share/card/${id}.png`).buffer(true).parse(binary).expect(200);
    expect(r.headers['content-type']).toBe('image/png');
    expect(r.headers['cache-control']).toMatch(/public/);
    const meta = await sharp(r.body as Buffer).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['png', 1200, 630]);
    const again = await request(app).get(`/api/share/card/${id}.png?lang=th`).buffer(true).parse(binary).expect(200);
    expect(Buffer.compare(again.body, r.body)).toBe(0);
    const en = await request(app).get(`/api/share/card/${id}.png?lang=en`).buffer(true).parse(binary).expect(200);
    expect((await sharp(en.body as Buffer).metadata()).width).toBe(1200);

    await request(app).get('/api/share/card/999999.png').expect(404);
    await request(app).get('/api/share/card/abc.png').expect(404);
  });

  it('run PNG for an existing run; refunded or unknown run → 404', async () => {
    const { agent, runId } = await paidSolo(app);
    await agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1]))
      .expect(200);
    const r = await request(app).get(`/api/share/run/${runId}.png`).buffer(true).parse(binary).expect(200);
    expect(r.headers['content-type']).toBe('image/png');
    const meta = await sharp(r.body as Buffer).metadata();
    expect([meta.width, meta.height]).toEqual([1200, 630]);
    await request(app).get('/api/share/run/999999.png').expect(404);
    await getPool().query("UPDATE runs SET status = 'refunded' WHERE id = ?", [runId]);
    await request(app).get(`/api/share/run/${runId}.png`).expect(404);
  });

  it('share pages carry og:image/og:title and send people to the app; the nickname is shown for adults only', async () => {
    const adult = await paidSolo(app);
    const p = await adult.agent
      .post('/api/explore/1/plays')
      .send(exploreBody([1, 1, 1]))
      .expect(200);
    const html = await request(app).get(`/api/share/card/${p.body.card_id}?lang=en`).expect(200);
    expect(html.headers['content-type']).toMatch(/text\/html/);
    expect(html.text).toContain(`/api/share/card/${p.body.card_id}.png?lang=en`);
    expect(html.text).toMatch(/<meta property="og:title" content="Grass tree, [^"]+, ATK 2,000">/);
    expect(html.text).toContain('http-equiv="refresh"');
    const run = await request(app).get(`/api/share/run/${adult.runId}`).expect(200);
    expect(run.text).toContain(`/api/share/run/${adult.runId}.png`);

    const { cardShareData } = await import('../src/modules/share/service');
    expect((await cardShareData(getPool(), p.body.card_id, 'th', s)).data.owner).toBe(adult.me.nickname);
    // an under-15 player's card: no nickname on the image
    const kidId = await insertUser('0899999999', 'น้องเล็ก', 'under15');
    const [ins] = await getPool().query<any>(
      "INSERT INTO user_cards (user_id, template_id, season_id, best_step, atk, tier, serial, earned_at) VALUES (?, 3, 1, 5, 750, 'common', 'BCQ27-E1-999999', UTC_TIMESTAMP(3))",
      [kidId],
    );
    const kid = await cardShareData(getPool(), Number(ins.insertId), 'th', s);
    expect(kid.data.owner).toBeNull();
    // a reported nickname is not shown either
    await getPool().query("UPDATE users SET nickname_status = 'reported' WHERE id = ?", [adult.me.id]);
    expect((await cardShareData(getPool(), p.body.card_id, 'th', s)).data.owner).toBeNull();
    await request(app)
      .get(`/api/share/card/${Number(ins.insertId)}.png`)
      .buffer(true)
      .parse(binary)
      .expect(200);
  });
});

/** supertest parser that keeps the PNG bytes */
function binary(res: any, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
}
