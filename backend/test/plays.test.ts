// Phase 3 · POST /plays (03 §4, 04 §2–§6 §10), collection, card detail, bonus quiz.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Settings } from '@bcq/shared';
import { atkFor, zonedTimeToUtc } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, getPool, one, q } from '../src/db';
import { now } from '../src/lib/time';
import { settings } from '../src/settings';
import {
  checkinToken,
  ledgerSum,
  paidSolo,
  pinnedFallback,
  playBody,
  resetClock,
  resetPlayerData,
  setBangkokTime,
  snapshotStations,
  TEST_DAY,
} from './helpers';

const app = createApp();
let s: Settings;
let restoreStations: () => Promise<void>;
let quizBackup: { id: number; quiz: unknown }[] = [];

const QUIZ = {
  th: { q: 'สับปะรดสีเก็บน้ำไว้ที่ไหน', choices: ['ราก', 'ดอก', 'แอ่งกลางกอใบ', 'เมล็ด'] },
  en: { q: 'Where does a bromeliad keep water?', choices: ['Roots', 'Flower', 'The leaf cup', 'Seeds'] },
  answer: 2,
};
const QUIZ7 = { th: { q: 'ถังทองเก็บน้ำไว้ที่ไหน', choices: ['ลำต้น', 'หนาม'] }, answer: 0 };

beforeAll(async () => {
  await resetPlayerData();
  s = await settings();
  restoreStations = await snapshotStations();
  quizBackup = await q<{ id: number; quiz: unknown }>(
    getPool(),
    'SELECT id, quiz FROM card_templates WHERE id IN (4, 26)',
  );
  await getPool().query('UPDATE card_templates SET quiz = ? WHERE id = 26', [JSON.stringify(QUIZ)]);
  await getPool().query('UPDATE card_templates SET quiz = ? WHERE id = 4', [JSON.stringify(QUIZ7)]);
});
beforeEach(() => setBangkokTime('10:00'));
afterEach(async () => {
  resetClock();
  await restoreStations();
});
afterAll(async () => {
  for (const r of quizBackup) {
    const v = r.quiz == null ? null : typeof r.quiz === 'string' ? r.quiz : JSON.stringify(r.quiz);
    await getPool().query('UPDATE card_templates SET quiz = ? WHERE id = ?', [v, r.id]);
  }
  await restoreStations();
  await closePool();
});

const pipes = (levels: number) => ({ rawScore: levels, finishedLevels: levels });
const quizRaw = (correct: number) => ({ rawScore: correct });
const lotus = (solved: boolean, correct = 1) => ({
  rawScore: solved ? 1 : 0,
  extra: { solved: solved ? 1 : 0, moves: 30, seconds: 60, correct },
});
const ledger = (userId: number, reason: string) =>
  q<{ delta: number; ref_type: string; ref_id: number; season_id: number; note: string | null }>(
    getPool(),
    'SELECT delta, ref_type, ref_id, season_id, note FROM gp_ledger WHERE user_id = ? AND reason = ? ORDER BY id',
    [userId, reason],
  );
const bkk = (time: string) => zonedTimeToUtc(TEST_DAY, time, 'Asia/Bangkok').toISOString();

/** balance = SUM(ledger) = sum of plays.gp_awarded + other sources; play ledger rows match plays.gp_awarded */
async function expectLedgerConsistent(userId: number, agent: ReturnType<typeof request.agent>) {
  const sum = await ledgerSum(userId);
  const cur = (await agent.get('/api/me/run/current').expect(200)).body;
  expect(cur.gp_balance).toBe(sum);
  const plays = await one<{ s: number }>(
    getPool(),
    'SELECT COALESCE(SUM(gp_awarded),0) AS s FROM plays WHERE user_id = ?',
    [userId],
  );
  const led = await one<{ s: number }>(
    getPool(),
    "SELECT COALESCE(SUM(delta),0) AS s FROM gp_ledger WHERE user_id = ? AND reason = 'play'",
    [userId],
  );
  expect(Number(led?.s)).toBe(Number(plays?.s));
}

describe('POST /plays · scoring on the server', () => {
  it('pipes: levels → step from settings.step_rules → ATK/tier of the mode row → GP = ATK ÷ the mode divisor; card with a serial', async () => {
    const { agent, me, runId } = await paidSolo(app);
    const token = await checkinToken(agent, 5);
    const r = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(3)))
      .expect(200);
    expect(r.body).toMatchObject({
      station_id: 5,
      step: 6,
      atk: 1000,
      tier: 'common',
      upgraded: true,
      previous_step: null,
      gp_awarded: 130,
      gp_balance: 150,
      plays_left: 2,
      run_completed: false,
      run_just_completed: false,
      bonuses: [],
      quiz_available: true,
      flagged: false,
    });
    expect(r.body.card).toMatchObject({
      kind: 'hero',
      tier: 'common',
      atk: 1000,
      step: 6,
      templateId: 26,
      no: 'No.05/10',
    });
    expect(r.body.card.serial).toMatch(/^BCQ27-05-\d{6}$/);
    expect(r.body.card.id).toBe(r.body.card_id);
    const play = await one(getPool(), 'SELECT * FROM plays WHERE id = ?', [r.body.play_id]);
    expect(play).toMatchObject({
      user_id: me.id,
      run_id: runId,
      station_id: 5,
      game_type: 'pipes',
      play_mode: 'medium',
      attempt_no: 1,
      step: 6,
      atk: 1000,
      gp_awarded: 130,
    });
    expect((await ledger(me.id, 'play')).map((x) => [x.delta, x.ref_type, x.ref_id, x.season_id])).toEqual([
      [130, 'play', r.body.play_id, 1],
    ]);
    const run = await one(getPool(), 'SELECT run_score, completed_at FROM runs WHERE id = ?', [runId]);
    expect(run).toMatchObject({ run_score: 380, completed_at: null });
    await expectLedgerConsistent(me.id, agent);
  });

  it('rootmaze (station 7): levels + hearts + time → step 10 legend; same rule tables per mode', async () => {
    const { agent } = await paidSolo(app);
    const token = await checkinToken(agent, 7);
    const r = await agent
      .post('/api/plays')
      .send(playBody(token, 'rootmaze', { rawScore: 3, finishedLevels: 3, livesLeft: 3, extra: { timeLeft: 60 } }))
      .expect(200);
    expect(r.body).toMatchObject({ step: 10, atk: 2000, tier: 'legend', gp_awarded: 250 });
    expect(r.body.card.serial).toMatch(/^BCQ27-07-/);
  });

  it('ATK and tier follow the run mode (easy / hard rows)', async () => {
    const easy = await paidSolo(app, { mode: 'easy' });
    const e = await easy.agent
      .post('/api/plays')
      .send(playBody(await checkinToken(easy.agent, 5), 'pipes', pipes(2)))
      .expect(200);
    expect(e.body).toMatchObject({ step: 4, atk: atkFor(4, 'easy', s.atk_table), tier: 'seedling', gp_awarded: 40 });
    const hard = await paidSolo(app, { mode: 'hard' });
    const h = await hard.agent
      .post('/api/plays')
      .send(playBody(await checkinToken(hard.agent, 5), 'pipes', pipes(5)))
      .expect(200);
    expect(h.body).toMatchObject({ step: 10, atk: 2500, tier: 'legend', gp_awarded: 830 });
    // serial sequence goes up per card number
    expect(Number(h.body.card.serial.slice(-6))).toBeGreaterThan(Number(e.body.card.serial.slice(-6)));
  });

  it('fallback game: same card and ATK row; only the station game or its pinned fallback (GAME_MISMATCH)', async () => {
    const { agent } = await paidSolo(app);
    const token = await checkinToken(agent, 5);
    for (const [game, fb] of [
      ['pitcher', false],
      ['fb_planthome', false],
      ['pipes', true],
      ['fb_spotdiff', true],
      ['fb_quiz', true],
      ['explorer_lens', false],
    ] as const) {
      const r = await agent
        .post('/api/plays')
        .send(playBody(token, game, quizRaw(5), { is_fallback: fb }))
        .expect(400);
      expect(r.body.error.code).toBe('GAME_MISMATCH');
    }
    const ok = await agent
      .post('/api/plays')
      .send(playBody(token, 'fb_planthome', { rawScore: 8 }, { is_fallback: true }))
      .expect(200);
    // fb_planthome: round(8 ÷ plants (medium 8?) × 10) — whatever the param, the hero card of station 5 comes back
    expect(ok.body.card.templateId).toBe(26);
    expect(ok.body.tier).not.toBe('heritage');
    const play = await one(getPool(), 'SELECT is_fallback, game_type FROM plays WHERE id = ?', [ok.body.play_id]);
    expect(play).toMatchObject({ is_fallback: 1, game_type: 'fb_planthome' });
    await agent
      .post('/api/plays')
      .send({ ...playBody(token, 'pipes', pipes(1)), raw: { rawScore: 'x' } })
      .expect(400);
  });

  it('heritage station 6: no ATK, heritage tier, GP = mode-row ATK ÷ the mode divisor; a lower replay never lowers the card', async () => {
    const { agent, me } = await paidSolo(app);
    const token = await checkinToken(agent, 6);
    const r = await agent
      .post('/api/plays')
      .send(playBody(token, 'lotuspuzzle', lotus(true), { duration_ms: 60_000 }))
      .expect(200);
    expect(r.body).toMatchObject({ station_id: 6, step: 10, atk: null, tier: 'heritage', gp_awarded: 250 });
    expect(r.body.card).toMatchObject({ kind: 'heritage', tier: 'heritage', atk: null, step: 10 });
    const low = await agent
      .post('/api/plays')
      .send(playBody(token, 'lotuspuzzle', lotus(false, 0.5), { duration_ms: 60_000 }))
      .expect(200);
    expect(low.body).toMatchObject({ step: 2, atk: null, upgraded: false, previous_step: 10, gp_awarded: 50 });
    expect(low.body.card).toMatchObject({ step: 10, tier: 'heritage' });
    // station 6 never counts toward the run score
    expect((await one(getPool(), 'SELECT run_score FROM runs WHERE user_id = ?', [me.id]))?.run_score).toBe(0);
  });
});

describe('POST /plays · replays (04 §4)', () => {
  it('every replay pays its own full GP, a lower replay too, 4th play → REPLAY_LIMIT', async () => {
    const { agent, me } = await paidSolo(app);
    const token = await checkinToken(agent, 5);
    const a = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(3)))
      .expect(200);
    expect(a.body).toMatchObject({ step: 6, gp_awarded: 130, plays_left: 2 });
    const b = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(5)))
      .expect(200);
    expect(b.body).toMatchObject({
      step: 10,
      atk: 2000,
      tier: 'legend',
      upgraded: true,
      previous_step: 6,
      gp_awarded: 250,
      plays_left: 1,
    });
    const c = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(1)))
      .expect(200);
    expect(c.body).toMatchObject({
      step: 2,
      atk: 400,
      tier: 'seedling',
      upgraded: false,
      previous_step: 10,
      gp_awarded: 50,
      plays_left: 0,
    });
    expect(c.body.card).toMatchObject({ atk: 2000, step: 10, tier: 'legend' });
    const card = await one(
      getPool(),
      'SELECT atk, best_step, tier, best_play_id, upgraded_at FROM user_cards WHERE user_id = ?',
      [me.id],
    );
    expect(card).toMatchObject({ atk: 2000, best_step: 10, tier: 'legend', best_play_id: b.body.play_id });
    expect(card?.upgraded_at).not.toBeNull();
    expect((await q(getPool(), 'SELECT id FROM user_cards WHERE user_id = ?', [me.id])).length).toBe(1);

    const d = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(5)))
      .expect(409);
    expect(d.body.error).toMatchObject({ code: 'REPLAY_LIMIT', details: { station_id: 5, plays_today: 3 } });
    expect((await ledger(me.id, 'play')).map((x) => x.delta)).toEqual([130, 250, 50]);
    expect(
      (await q(getPool(), 'SELECT attempt_no FROM plays WHERE user_id = ? ORDER BY id', [me.id])).map(
        (x) => x.attempt_no,
      ),
    ).toEqual([1, 2, 3]);
    await expectLedgerConsistent(me.id, agent);
  });
});

describe('POST /plays · check-in token, offline results, idempotency', () => {
  it('expired token → 409 CHECKIN_EXPIRED; unknown or someone else’s token → 400 CHECKIN_INVALID', async () => {
    const { agent } = await paidSolo(app);
    const token = await checkinToken(agent, 5);
    const other = await paidSolo(app);
    const stolen = await other.agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(3)))
      .expect(400);
    expect(stolen.body.error.code).toBe('CHECKIN_INVALID');
    expect(
      (
        await agent
          .post('/api/plays')
          .send(playBody('x'.repeat(43), 'pipes', pipes(3)))
          .expect(400)
      ).body.error.code,
    ).toBe('CHECKIN_INVALID');
    setBangkokTime('10:31');
    const startedNow = new Date(now().getTime() - 5_000).toISOString();
    const r = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(3), { client_started_at: startedNow }))
      .expect(409);
    expect(r.body.error.code).toBe('CHECKIN_EXPIRED');
    await request(app)
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(3)))
      .expect(401);
  });

  it('offline result: judged at client_started_at (token still valid then) → accepted later', async () => {
    const { agent, me } = await paidSolo(app);
    const token = await checkinToken(agent, 5); // 10:00, valid until 10:30
    setBangkokTime('10:50');
    const r = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(4), { client_started_at: bkk('10:25') }))
      .expect(200);
    expect(r.body).toMatchObject({ step: 8, atk: 1500, gp_awarded: 190 });
    const play = await one(getPool(), 'SELECT client_started_at, play_date FROM plays WHERE user_id = ?', [me.id]);
    expect(new Date(play!.client_started_at).toISOString()).toBe(bkk('10:25'));
    // started after the token ran out → expired
    const late = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(4), { client_started_at: bkk('10:35') }))
      .expect(409);
    expect(late.body.error.code).toBe('CHECKIN_EXPIRED');
  });

  it('client_started_at in the future → 400 VALIDATION; before the check-in → 400 CHECKIN_INVALID', async () => {
    const { agent } = await paidSolo(app);
    const token = await checkinToken(agent, 5);
    const future = new Date(now().getTime() + 10 * 60_000).toISOString();
    const f = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(3), { client_started_at: future }))
      .expect(400);
    expect(f.body.error).toMatchObject({ code: 'VALIDATION', details: { field: 'client_started_at' } });
    const early = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(3), { client_started_at: bkk('09:00') }))
      .expect(400);
    expect(early.body.error.code).toBe('CHECKIN_INVALID');
    await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(3), { client_started_at: 'yesterday' }))
      .expect(400);
  });

  it('a run past park close takes no more results (RUN_EXPIRED), even for a game started before', async () => {
    setBangkokTime('16:00');
    const { agent } = await paidSolo(app);
    const token = await checkinToken(agent, 5);
    setBangkokTime('16:31');
    const r = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(3), { client_started_at: bkk('16:20') }))
      .expect(409);
    expect(r.body.error.code).toBe('RUN_EXPIRED');
  });

  it('same client_play_id again (also at the same time) → the same result, counted once', async () => {
    const { agent, me } = await paidSolo(app);
    const token = await checkinToken(agent, 5);
    const body = playBody(token, 'pipes', pipes(3), { client_play_id: 'offline-0001-abcdef' });
    const [a, b] = await Promise.all([agent.post('/api/plays').send(body), agent.post('/api/plays').send(body)]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(b.body).toEqual(a.body);
    setBangkokTime('10:45'); // token expired since: the stored result still comes back
    const c = await agent.post('/api/plays').send(body).expect(200);
    expect(c.body).toEqual(a.body);
    expect((await q(getPool(), 'SELECT id FROM plays WHERE user_id = ?', [me.id])).length).toBe(1);
    expect((await ledger(me.id, 'play')).map((x) => x.delta)).toEqual([130]);
    // another player may use the same client id (ids are per player)
    const other = await paidSolo(app);
    setBangkokTime('10:50');
    const t2 = await checkinToken(other.agent, 5);
    const o = await other.agent
      .post('/api/plays')
      .send({ ...body, checkin_token: t2, client_started_at: new Date(now().getTime() - 30_000).toISOString() })
      .expect(200);
    expect(o.body.play_id).not.toBe(a.body.play_id);
    await expectLedgerConsistent(me.id, agent);
  });
});

describe('POST /plays · plausibility (04 §10)', () => {
  it('a suspicious result is flagged but keeps the card and the GP', async () => {
    const { agent, me } = await paidSolo(app);
    const token = await checkinToken(agent, 5);
    const r = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(5), { duration_ms: 1500 }))
      .expect(200);
    expect(r.body).toMatchObject({ flagged: true, flag_reason: 'too_fast', step: 10, gp_awarded: 250 });
    expect(r.body.card).toMatchObject({ atk: 2000, tier: 'legend' });
    const play = await one(getPool(), 'SELECT flagged, flag_reason, review_status FROM plays WHERE id = ?', [
      r.body.play_id,
    ]);
    expect(play).toMatchObject({ flagged: 1, flag_reason: 'too_fast', review_status: 'pending' });
    const over = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(9), { events_digest: { maxTapsPerSecond: 30 } }))
      .expect(200);
    expect(over.body.flagged).toBe(true);
    expect(over.body.flag_reason.split(',').sort()).toEqual(['over_max', 'tap_rate']);
    expect((await ledger(me.id, 'play')).map((x) => x.delta)).toEqual([250, 250]);
  });
});

describe('POST /plays · run completion (03 §2, 04 §5 §6)', () => {
  it('10th station completes the run once: +complete, +perfect when every step is 10; later plays give no bonus again', async () => {
    const { agent, me, runId } = await paidSolo(app);
    let last: any = null;
    for (let st = 1; st <= 10; st++) {
      const token = await checkinToken(agent, st);
      const fb = await pinnedFallback(st, 10);
      last = (
        await agent
          .post('/api/plays')
          .send(playBody(token, fb.game, fb.raw, { is_fallback: true, duration_ms: 60_000 }))
          .expect(200)
      ).body;
      if (st < 10) expect(last).toMatchObject({ run_completed: false, bonuses: [] });
    }
    expect(last).toMatchObject({
      run_completed: true,
      run_just_completed: true,
      bonuses: [
        { kind: 'complete_bonus', gp: s.gp_sources.complete_bonus },
        { kind: 'perfect_bonus', gp: s.gp_sources.perfect_bonus },
      ],
    });
    const run = await one(getPool(), 'SELECT status, completed_at, run_score FROM runs WHERE id = ?', [runId]);
    expect(run?.status).toBe('completed');
    expect(run?.completed_at).not.toBeNull();
    // 9 of the 12 cards at the top ATK of medium = 9/12 of 9,000; station 6 has no ATK
    expect(run?.run_score).toBe(6750);
    // 10 × check-in 20 + 10 × 250 + 200 + 300
    expect(last.gp_balance).toBe(10 * 20 + 10 * 250 + 200 + 300);

    const token = await checkinToken(agent, 1);
    const fb1 = await pinnedFallback(1, 10);
    const again = await agent
      .post('/api/plays')
      .send(playBody(token, fb1.game, fb1.raw, { is_fallback: true, duration_ms: 60_000 }))
      .expect(200);
    expect(again.body).toMatchObject({ run_completed: true, run_just_completed: false, bonuses: [], gp_awarded: 250 });
    expect((await ledger(me.id, 'complete_bonus')).map((x) => [x.delta, x.ref_type, x.ref_id])).toEqual([
      [200, 'run', runId],
    ]);
    expect((await ledger(me.id, 'perfect_bonus')).length).toBe(1);
    const cur = (await agent.get('/api/me/run/current').expect(200)).body;
    expect(cur.run).toMatchObject({ status: 'completed', stations_done: 10, run_score: 6750 });
    await expectLedgerConsistent(me.id, agent);
  });

  it('complete without step 10 everywhere → only the complete bonus', async () => {
    const { agent, me } = await paidSolo(app);
    for (let st = 1; st <= 10; st++) {
      const token = await checkinToken(agent, st);
      const fb = await pinnedFallback(st, st === 3 ? 7 : 10);
      await agent
        .post('/api/plays')
        .send(playBody(token, fb.game, fb.raw, { is_fallback: true, duration_ms: 60_000 }))
        .expect(200);
    }
    expect((await ledger(me.id, 'complete_bonus')).length).toBe(1);
    expect((await ledger(me.id, 'perfect_bonus')).length).toBe(0);
    // a perfect replay at station 3 later in the day gives the perfect bonus then
    const token = await checkinToken(agent, 3);
    const fb3 = await pinnedFallback(3, 10);
    const r = await agent
      .post('/api/plays')
      .send(playBody(token, fb3.game, fb3.raw, { is_fallback: true, duration_ms: 60_000 }))
      .expect(200);
    expect(r.body.bonuses).toEqual([{ kind: 'perfect_bonus', gp: s.gp_sources.perfect_bonus }]);
    await expectLedgerConsistent(me.id, agent);
  });
});

describe('GET /seasons', () => {
  it('public list of live / ended seasons (no drafts), newest first, names in the request language', async () => {
    const db = getPool();
    const ids: number[] = [];
    const add = async (sql: string) => {
      const [r] = await db.query<any>(sql);
      ids.push(Number(r.insertId));
      return Number(r.insertId);
    };
    try {
      const old = await add(
        "INSERT INTO seasons (name_th, name_en, starts_at, ends_at, status) VALUES ('ฤดูกาลทดสอบเก่า', 'Old test season', '2025-01-01', '2025-03-31', 'ended')",
      );
      const older = await add(
        "INSERT INTO seasons (name_th, starts_at, ends_at, status) VALUES ('ฤดูกาลทดสอบเก่ากว่า', '2024-01-01', '2024-03-31', 'ended')",
      );
      const draft = await add(
        "INSERT INTO seasons (name_th, starts_at, ends_at, status) VALUES ('ฤดูกาลร่าง', '2028-01-01', '2028-03-31', 'draft')",
      );
      const statuses = new Map(
        (await q<any>(db, 'SELECT id, status FROM seasons')).map((x) => [Number(x.id), x.status]),
      );
      const th = (await request(app).get('/api/seasons').set('Accept-Language', 'th').expect(200)).body;
      expect(th.map((x: any) => x.id).sort()).toEqual(
        [...statuses]
          .filter(([, st]) => st !== 'draft')
          .map(([id]) => id)
          .sort(),
      );
      expect(th.some((x: any) => x.id === draft)).toBe(false);
      expect(th.every((x: any) => x.status === 'live' || x.status === 'ended')).toBe(true);
      const mine = th.filter((x: any) => x.id === old || x.id === older);
      expect(mine).toEqual([
        {
          id: old,
          name: 'ฤดูกาลทดสอบเก่า',
          status: 'ended',
          starts_at: '2025-01-01T00:00:00.000Z',
          ends_at: '2025-03-31T00:00:00.000Z',
        },
        {
          id: older,
          name: 'ฤดูกาลทดสอบเก่ากว่า',
          status: 'ended',
          starts_at: '2024-01-01T00:00:00.000Z',
          ends_at: '2024-03-31T00:00:00.000Z',
        },
      ]);
      // newest first
      const starts = th.map((x: any) => Date.parse(x.starts_at));
      expect(starts).toEqual([...starts].sort((a, b) => b - a));
      // English when there is one, else Thai
      const en = (await request(app).get('/api/seasons?lang=en').expect(200)).body;
      expect(en.find((x: any) => x.id === old).name).toBe('Old test season');
      expect(en.find((x: any) => x.id === older).name).toBe('ฤดูกาลทดสอบเก่ากว่า');
    } finally {
      if (ids.length) await db.query('DELETE FROM seasons WHERE id IN (?)', [ids]);
    }
  });
});

describe('GET /cards/showcase', () => {
  it('public: n random station cards of the season, cards with art first, a display tier + ATK from settings', async () => {
    const r = (await request(app).get('/api/cards/showcase?lang=en').expect(200)).body;
    expect(r.cards).toHaveLength(2);
    const ids = r.cards.map((c: any) => c.templateId);
    expect(new Set(ids).size).toBe(2);
    for (const c of r.cards) {
      expect(c.kind).toBe('hero');
      expect(c.art).toMatch(/^\/assets\/images\/card_/);
      expect(c.id).toBeUndefined();
      expect(c.step).toBeGreaterThanOrEqual(6);
      expect(c.atk).toBe(atkFor(c.step, 'medium', s.atk_table));
      expect(c.back).toBeUndefined();
    }
    expect((await request(app).get('/api/cards/showcase?n=4').expect(200)).body.cards).toHaveLength(4);
    await request(app).get('/api/cards/showcase?n=9').expect(400);
  });
});

describe('GET /me/cards · GET /cards/:id', () => {
  it('collection: every card of the season, owned with real values, the rest as shadows', async () => {
    const { agent } = await paidSolo(app);
    await agent
      .post('/api/plays')
      .send(playBody(await checkinToken(agent, 5), 'pipes', pipes(3)))
      .expect(200);
    await agent.post('/api/checkins').send({ qr: 'BCQ:P:9' }).expect(200); // knowledge sign → card
    const r = await agent.get('/api/me/cards').expect(200);
    expect(r.body.season).toEqual({ id: 1, name: { th: 'ฤดูกาล 1', en: 'Season 1', zh: '第1赛季' } });
    expect(r.body.total).toBe(r.body.cards.length);
    expect(r.body.total).toBe(26);
    expect(r.body.owned).toBe(2);
    const by = (tid: number) => r.body.cards.find((c: any) => c.template_id === tid);
    expect(by(26)).toMatchObject({ owned: true, station_id: 5, kind: 'hero', tier: 'common', atk: 1000, step: 6 });
    expect(by(26).serial).toMatch(/^BCQ27-05-/);
    expect(by(26).earnedAt).toBeTruthy();
    expect(by(9)).toMatchObject({ owned: true, station_id: null, kind: 'knowledge', tier: 'common', atk: null });
    expect(by(9).serial).toMatch(/^BCQ27-K4-/);
    expect(by(25)).toMatchObject({ owned: false, station_id: 1, kind: 'hero', tier: 'seedling', atk: null });
    expect(by(25).serial).toBeUndefined();
    expect(by(25).id).toBeUndefined();
    expect(by(21)).toMatchObject({ owned: false, station_id: 6, kind: 'heritage', tier: 'heritage' });
    expect(by(1)).toMatchObject({ owned: false, kind: 'heritage', tier: 'heritage' });
    expect(by(14)).toMatchObject({ owned: false, kind: 'secret', tier: 'common' });
    expect(r.body.cards[0].station_id).toBe(1);
    expect(r.body.cards.slice(0, 10).map((c: any) => c.station_id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // language and explicit season
    const en = await agent.get('/api/me/cards?season=1&lang=en').expect(200);
    expect(en.body.cards.find((c: any) => c.template_id === 26).cardName).toBe('Bromeliad');
    expect((await agent.get('/api/me/cards?season=999').expect(404)).body.error.code).toBe('SEASON_NOT_FOUND');
    await request(app).get('/api/me/cards').expect(401);
  });

  it('card detail: front + back for the owner; anyone else → 404 CARD_NOT_FOUND', async () => {
    const { agent } = await paidSolo(app);
    const play = await agent
      .post('/api/plays')
      .send(
        playBody(await checkinToken(agent, 7), 'rootmaze', {
          rawScore: 2,
          finishedLevels: 2,
          livesLeft: 1,
          extra: { timeLeft: 10 },
        }),
      )
      .expect(200);
    const id = play.body.card_id;
    const r = await agent.get(`/api/cards/${id}`).expect(200);
    expect(r.body).toMatchObject({
      station_id: 7,
      template_id: 4,
      quiz: { available: true, answered: false, correct: null },
    });
    expect(r.body.share).toEqual({
      page: `http://localhost:5173/api/share/card/${id}`,
      image: `http://localhost:5173/api/share/card/${id}.png`,
    });
    expect(r.body.card).toMatchObject({
      id,
      kind: 'hero',
      cardName: 'ถังทอง',
      sci: 'Kroenleinia grusonii',
      no: 'No.07/10',
      step: play.body.step,
    });
    expect(r.body.card.back).toBeTypeOf('object');
    expect(r.body.card.fact).toBeTruthy();
    const other = await paidSolo(app);
    expect((await other.agent.get(`/api/cards/${id}`).expect(404)).body.error.code).toBe('CARD_NOT_FOUND');
    expect((await other.agent.get('/api/cards/999999').expect(404)).body.error.code).toBe('CARD_NOT_FOUND');
    await agent.get('/api/cards/abc').expect(400);
  });
});

describe('bonus quiz (04 §5: once per card)', () => {
  it('question without the answer; right answer +GP once; no second try', async () => {
    const { agent, me } = await paidSolo(app);
    const play = await agent
      .post('/api/plays')
      .send(playBody(await checkinToken(agent, 5), 'pipes', pipes(3)))
      .expect(200);
    expect(play.body.quiz_available).toBe(true);
    const id = play.body.card_id;
    const qz = await agent.get(`/api/cards/${id}/quiz`).expect(200);
    expect(qz.body).toEqual({ template_id: 26, q: QUIZ.th.q, choices: QUIZ.th.choices, gp: s.gp_sources.quiz });
    expect(JSON.stringify(qz.body)).not.toMatch(/answer/);
    const en = await agent.get(`/api/cards/${id}/quiz?lang=en`).expect(200);
    expect(en.body.q).toBe(QUIZ.en.q);
    // the card detail never carries the answer either
    expect(JSON.stringify((await agent.get(`/api/cards/${id}`).expect(200)).body)).not.toMatch(/"answer"/);

    await agent.post(`/api/cards/${id}/quiz`).send({ choice: 9 }).expect(400);
    const before = await ledgerSum(me.id);
    const a = await agent.post(`/api/cards/${id}/quiz`).send({ choice: 2 }).expect(200);
    expect(a.body).toEqual({
      correct: true,
      answer: 2,
      gp_awarded: s.gp_sources.quiz,
      gp_balance: before + s.gp_sources.quiz,
    });
    const again = await agent.post(`/api/cards/${id}/quiz`).send({ choice: 2 }).expect(409);
    expect(again.body.error.code).toBe('QUIZ_ALREADY_ANSWERED');
    expect((await agent.get(`/api/cards/${id}/quiz`).expect(409)).body.error.code).toBe('QUIZ_ALREADY_ANSWERED');
    expect((await agent.get(`/api/cards/${id}`).expect(200)).body.quiz).toEqual({
      available: false,
      answered: true,
      correct: true,
    });
    expect((await ledger(me.id, 'quiz')).map((x) => [x.delta, x.ref_type, x.ref_id, x.season_id])).toEqual([
      [20, 'card', id, 1],
    ]);
    // a replay of the station now says the quiz is done
    const token = await checkinToken(agent, 5);
    expect(
      (
        await agent
          .post('/api/plays')
          .send(playBody(token, 'pipes', pipes(3)))
          .expect(200)
      ).body.quiz_available,
    ).toBe(false);
    await expectLedgerConsistent(me.id, agent);
  });

  it('wrong answer → 0 GP, the answer is shown, no retry', async () => {
    const { agent, me } = await paidSolo(app);
    const play = await agent
      .post('/api/plays')
      .send(
        playBody(await checkinToken(agent, 7), 'rootmaze', {
          rawScore: 3,
          finishedLevels: 3,
          livesLeft: 3,
          extra: { timeLeft: 30 },
        }),
      )
      .expect(200);
    const id = play.body.card_id;
    const r = await agent.post(`/api/cards/${id}/quiz`).send({ choice: 1 }).expect(200);
    expect(r.body).toMatchObject({ correct: false, answer: 0, gp_awarded: 0 });
    expect((await agent.post(`/api/cards/${id}/quiz`).send({ choice: 0 }).expect(409)).body.error.code).toBe(
      'QUIZ_ALREADY_ANSWERED',
    );
    expect((await agent.get(`/api/cards/${id}`).expect(200)).body.quiz).toEqual({
      available: false,
      answered: true,
      correct: false,
    });
    expect((await ledger(me.id, 'quiz')).length).toBe(0);
  });

  it('a card without a quiz → 404 QUIZ_NOT_FOUND; another player’s card → 404 CARD_NOT_FOUND', async () => {
    const { agent } = await paidSolo(app);
    const play = await agent
      .post('/api/plays')
      .send(playBody(await checkinToken(agent, 1), 'fb_quiz', quizRaw(6), { is_fallback: true, duration_ms: 60_000 }))
      .expect(200);
    expect(play.body.quiz_available).toBe(false);
    const id = play.body.card_id;
    expect((await agent.get(`/api/cards/${id}/quiz`).expect(404)).body.error.code).toBe('QUIZ_NOT_FOUND');
    expect((await agent.post(`/api/cards/${id}/quiz`).send({ choice: 0 }).expect(404)).body.error.code).toBe(
      'QUIZ_NOT_FOUND',
    );
    const other = await paidSolo(app);
    expect((await other.agent.get(`/api/cards/${id}/quiz`).expect(404)).body.error.code).toBe('CARD_NOT_FOUND');
    expect((await other.agent.post(`/api/cards/${id}/quiz`).send({ choice: 0 }).expect(404)).body.error.code).toBe(
      'CARD_NOT_FOUND',
    );
  });
});

describe('plant sign cards and the season set (04 §3 §5)', () => {
  it('knowledge/heritage signs give their card; a hero plant sign does not; all species → set bonus + secret card once', async () => {
    const { agent, me } = await paidSolo(app);
    await agent.post('/api/checkins').send({ qr: 'BCQ:P:1' }).expect(200); // heritage sign (H1)
    await agent.post('/api/checkins').send({ qr: 'BCQ:P:25' }).expect(200); // hero plant sign: GP only
    const owned = await q<{ template_id: number; tier: string | null; serial: string }>(
      getPool(),
      'SELECT template_id, tier, serial FROM user_cards WHERE user_id = ? ORDER BY template_id',
      [me.id],
    );
    expect(owned.map((c) => [c.template_id, c.tier])).toEqual([[1, 'heritage']]);
    expect(owned[0].serial).toMatch(/^BCQ27-H1-\d{6}$/);

    // hand the player every other non-secret card except knowledge K4 (plant 9), then scan that sign
    const rest = await q<{ id: number }>(
      getPool(),
      "SELECT id FROM card_templates WHERE season_id = 1 AND kind <> 'secret' AND id NOT IN (1, 9)",
    );
    for (const t of rest) {
      await getPool().query('INSERT INTO user_cards (user_id, template_id, season_id, serial) VALUES (?, ?, 1, ?)', [
        me.id,
        t.id,
        `T-${me.id}-${t.id}`,
      ]);
    }
    expect((await ledger(me.id, 'set_bonus')).length).toBe(0);
    await agent.post('/api/checkins').send({ qr: 'BCQ:P:9' }).expect(200);
    expect((await ledger(me.id, 'set_bonus')).map((x) => [x.delta, x.ref_type, x.ref_id, x.season_id])).toEqual([
      [s.gp_sources.set_bonus, 'season', 1, 1],
    ]);
    const col = (await agent.get('/api/me/cards').expect(200)).body;
    expect(col.owned).toBe(26);
    const secret = col.cards.find((c: any) => c.kind === 'secret');
    expect(secret).toMatchObject({ owned: true, ownerName: me.nickname });
    // nothing twice
    await agent.post('/api/checkins').send({ qr: 'BCQ:P:9' }).expect(200);
    await agent.post('/api/checkins').send({ qr: 'BCQ:P:5' }).expect(200);
    expect((await ledger(me.id, 'set_bonus')).length).toBe(1);
    expect(
      (
        await q(
          getPool(),
          "SELECT uc.id FROM user_cards uc JOIN card_templates t ON t.id = uc.template_id WHERE uc.user_id = ? AND t.kind = 'secret'",
          [me.id],
        )
      ).length,
    ).toBe(1);
    await expectLedgerConsistent(me.id, agent);
  });
});
