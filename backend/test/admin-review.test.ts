// Phase 6 · AdminReview (docs/08, 04 §6 §10): flagged plays (confirm / void with GP + bonus reversal and card
// roll-back), reported nicknames / group names (keep / replace), roles, audit rows, leaderboard cache cleared.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Settings } from '@bcq/shared';
import { atkFor, isRandomNickname } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, getPool, json, one, q } from '../src/db';
import { randomSafeName } from '../src/modules/admin-review/service';
import { settings } from '../src/settings';
import {
  buyGroup,
  checkinToken,
  ledgerSum,
  paidSolo,
  pinnedFallback,
  playBody,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
  signUp,
  snapshotStations,
  staffAgent,
} from './helpers';

const app = createApp();
const db = () => getPool();
let s: Settings;
let restoreStations: () => Promise<void>;

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
  s = await settings();
  restoreStations = await snapshotStations();
});
beforeEach(() => setBangkokTime('10:00'));
afterEach(async () => {
  resetClock();
  await restoreStations();
});
afterAll(async () => {
  await restoreStations();
  await resetStaffData();
  await closePool();
});

const pipes = (levels: number) => ({ rawScore: levels, finishedLevels: levels });
type Agent = ReturnType<typeof request.agent>;

const board = async () =>
  (await request(app).get('/api/leaderboard?kind=solo&period=today').expect(200)).body as {
    rows: { name: string; score: number }[];
  };
const boardNames = async () => (await board()).rows.map((r) => r.name);
const auditRows = (action: string) =>
  q<{ id: number; actor_type: string; actor_id: number; target: string; payload: unknown }>(
    db(),
    'SELECT id, actor_type, actor_id, target, payload FROM audit_log WHERE action = ? ORDER BY id',
    [action],
  );
const ledgerRows = (userId: number) =>
  q<{
    delta: number;
    reason: string;
    ref_type: string | null;
    ref_id: number | null;
    staff_id: number | null;
    note: string | null;
  }>(db(), 'SELECT delta, reason, ref_type, ref_id, staff_id, note FROM gp_ledger WHERE user_id = ? ORDER BY id', [
    userId,
  ]);

/** the player's balance as the player app shows it == SUM(gp_ledger) */
async function expectBalance(userId: number, agent: Agent) {
  const sum = await ledgerSum(userId);
  const cur = (await agent.get('/api/me/run/current').expect(200)).body;
  expect(cur.gp_balance).toBe(sum);
  return sum;
}

let staffSeq = 0;
const newStaff = (role: 'admin' | 'staff' = 'admin') => staffAgent(app, `test_rev${++staffSeq}`, role);
const staffId = async (login: string) =>
  Number((await one<{ id: number }>(db(), 'SELECT id FROM staff_users WHERE login = ?', [login]))!.id);

describe('roles', () => {
  it('no session → 401; staff and admin may review', async () => {
    for (const path of ['/api/admin/review/plays', '/api/admin/review/names', '/api/admin/review/counts']) {
      expect((await request(app).get(path).expect(401)).body.error.code).toBe('NO_SESSION');
    }
    await request(app).post('/api/admin/review/plays/1').send({ decision: 'ok' }).expect(401);
    await request(app).post('/api/admin/review/names/user/1').send({ decision: 'keep' }).expect(401);
    const st = await newStaff('staff');
    expect((await st.get('/api/admin/review/plays').expect(200)).body).toMatchObject({
      items: [],
      paging: { page: 1, per_page: 20, total: 0 },
    });
    const ad = await newStaff('admin');
    expect((await ad.get('/api/admin/review/counts').expect(200)).body).toEqual({ plays: 0, names: 0 });
    // a player session is not a staff session
    const p = await signUp(app);
    await p.agent.get('/api/admin/review/plays').expect(401);
  });

  it('validation: bad status / decision / kind → 400; unknown play / name → 404', async () => {
    const ad = await newStaff();
    await ad.get('/api/admin/review/plays?page=0').expect(400);
    await ad.get('/api/admin/review/done?page=0').expect(400);
    await ad.get('/api/admin/review/names/suggest?kind=shop').expect(400);
    await ad.post('/api/admin/review/plays/1').send({ decision: 'maybe' }).expect(400);
    await ad.post('/api/admin/review/names/shop/1').send({ decision: 'keep' }).expect(400);
    expect((await ad.post('/api/admin/review/plays/999999').send({ decision: 'ok' }).expect(404)).body.error.code).toBe(
      'PLAY_NOT_FOUND',
    );
    expect(
      (await ad.post('/api/admin/review/names/user/999999').send({ decision: 'keep' }).expect(404)).body.error.code,
    ).toBe('NAME_NOT_FOUND');
  });
});

describe('flagged plays', () => {
  it('list → confirm: the run comes back on the board (cache cleared), audited, no GP change, 409 the 2nd time', async () => {
    await resetPlayerData();
    const login = `test_rev${++staffSeq}`;
    const ad = await staffAgent(app, login, 'staff');
    const sid = await staffId(login);
    const { agent, me, runId } = await paidSolo(app);
    const token = await checkinToken(agent, 5);
    const r = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(5), { duration_ms: 1500, events_digest: { taps: 30, maxTapsPerSecond: 4 } }))
      .expect(200);
    expect(r.body).toMatchObject({ flagged: true, flag_reason: 'too_fast', step: 10, atk: 2000 });

    expect(await boardNames()).not.toContain(me.nickname); // held (and the board is now cached)
    const list = (await ad.get('/api/admin/review/plays').expect(200)).body;
    expect(list.counts).toEqual({ plays: 1, names: 0 });
    expect(list.paging).toEqual({ page: 1, per_page: 20, total: 1 });
    expect(list.items[0]).toMatchObject({
      id: r.body.play_id,
      status: 'pending',
      player: { id: me.id, nickname: me.nickname, age_group: 'adult', nickname_status: 'ok' },
      run: { id: runId, mode: 'medium', play_date: '2027-01-15', run_score: 750, run_score_without: 0, group: null },
      station_id: 5,
      spot: null,
      game_type: 'pipes',
      is_fallback: false,
      raw_score: 5,
      step: 10,
      atk: 2000,
      tier: 'legend',
      gp_awarded: 200,
      duration_ms: 1500,
      flags: ['too_fast'],
      digest: { taps: 30, maxTapsPerSecond: 4 },
      created_date: '2027-01-15',
      created_time: '10:00',
    });
    expect(list.items[0].digest.client_play_id).toBeUndefined();
    expect((await ad.get('/api/admin/review/counts').expect(200)).body).toEqual({ plays: 1, names: 0 });

    const before = await ledgerSum(me.id);
    const ok = (
      await ad
        .post(`/api/admin/review/plays/${r.body.play_id}`)
        .send({ decision: 'ok', note: 'ผู้เล่นเก่งจริง' })
        .expect(200)
    ).body;
    expect(ok).toEqual({
      ok: true,
      id: r.body.play_id,
      status: 'confirmed',
      run_score: 750,
      gp_reversed: 0,
      gp_uncollected: 0,
      bonuses_reversed: [],
      card: null,
      counts: { plays: 0, names: 0 },
    });
    expect(await ledgerSum(me.id)).toBe(before);
    expect(
      await one(db(), 'SELECT review_status, reviewed_by, flagged FROM plays WHERE id = ?', [r.body.play_id]),
    ).toMatchObject({
      review_status: 'confirmed',
      reviewed_by: sid,
      flagged: 1,
    });
    // cache cleared: shows at once (the board was cached a moment ago)
    expect((await board()).rows.find((x) => x.name === me.nickname)?.score).toBe(750);
    const a = (await auditRows('review_play')).at(-1)!;
    expect(a).toMatchObject({ actor_type: 'staff', actor_id: sid, target: `play:${r.body.play_id}` });
    expect(json<any>(a.payload, {})).toMatchObject({
      decision: 'ok',
      note: 'ผู้เล่นเก่งจริง',
      user_id: me.id,
      run_id: runId,
    });

    expect(
      (await ad.post(`/api/admin/review/plays/${r.body.play_id}`).send({ decision: 'void' }).expect(409)).body.error
        .code,
    ).toBe('ALREADY_REVIEWED');
    expect((await ad.get('/api/admin/review/plays').expect(200)).body.items).toEqual([]);
    const done = (await ad.get('/api/admin/review/done').expect(200)).body;
    expect(done).toEqual({
      items: [
        {
          id: a.id,
          kind: 'play',
          decision: 'ok',
          name: me.nickname,
          old_name: null,
          station_id: 5,
          flags: ['too_fast'],
          reasons: [],
          note: 'ผู้เล่นเก่งจริง',
          by: `ทดสอบ ${login}`,
          at: expect.stringMatching(/^2027-01-15T03:00:/),
        },
      ],
      paging: { page: 1, per_page: 20, total: 1 },
    });
  });

  it('void: run score recomputed, card back to the previous best, GP taken back with a new ledger row, sum(ledger) == balance', async () => {
    await resetPlayerData();
    const login = `test_rev${++staffSeq}`;
    const ad = await staffAgent(app, login);
    const sid = await staffId(login);
    const { agent, me, runId } = await paidSolo(app);
    const t5 = await checkinToken(agent, 5);
    const first = (
      await agent
        .post('/api/plays')
        .send(playBody(t5, 'pipes', pipes(3)))
        .expect(200)
    ).body; // step 6, ATK 1000, 100 GP
    expect(first).toMatchObject({ flagged: false, step: 6, atk: 1000, gp_awarded: 100 });
    const cheat = (
      await agent
        .post('/api/plays')
        .send(playBody(t5, 'pipes', pipes(5), { duration_ms: 1500 }))
        .expect(200)
    ).body; // step 10, +100 GP
    expect(cheat).toMatchObject({ flagged: true, step: 10, atk: 2000, gp_awarded: 100, upgraded: true });
    const ledgerBefore = await ledgerRows(me.id);
    const balanceBefore = await expectBalance(me.id, agent);

    const item = (await ad.get('/api/admin/review/plays').expect(200)).body.items[0];
    expect(item.run).toMatchObject({ run_score: 750, run_score_without: 380 });

    const v = (
      await ad
        .post(`/api/admin/review/plays/${cheat.play_id}`)
        .send({ decision: 'void', note: 'จบใน 1.5 วิ' })
        .expect(200)
    ).body;
    expect(v).toMatchObject({
      ok: true,
      status: 'voided',
      run_score: 380,
      gp_reversed: 100,
      gp_uncollected: 0,
      bonuses_reversed: [],
      card: { id: cheat.card_id, step: 6, atk: 1000, tier: 'common' },
      counts: { plays: 0, names: 0 },
    });
    // ledger: the old rows untouched, one new reversal row
    const after = await ledgerRows(me.id);
    expect(after.slice(0, ledgerBefore.length)).toEqual(ledgerBefore);
    expect(after.slice(ledgerBefore.length)).toEqual([
      {
        delta: -100,
        reason: 'staff_adjust',
        ref_type: 'play_void',
        ref_id: cheat.play_id,
        staff_id: sid,
        note: 'ตัดคะแนนผลเล่นที่ผิดปกติ (สถานี 5)',
      },
    ]);
    expect(await expectBalance(me.id, agent)).toBe(balanceBefore - 100);
    expect(await one(db(), 'SELECT run_score FROM runs WHERE id = ?', [runId])).toEqual({ run_score: 380 });
    expect(await one(db(), 'SELECT review_status, gp_awarded FROM plays WHERE id = ?', [cheat.play_id])).toEqual({
      review_status: 'voided',
      gp_awarded: 100,
    });
    expect(
      await one(db(), 'SELECT best_step, atk, tier, best_play_id FROM user_cards WHERE id = ?', [cheat.card_id]),
    ).toEqual({
      best_step: 6,
      atk: 1000,
      tier: 'common',
      best_play_id: first.play_id,
    });
    // the voided result never counts on the board: the run shows with the remaining score
    expect((await board()).rows.find((x) => x.name === me.nickname)?.score).toBe(380);
    const a = json<any>((await auditRows('review_play')).at(-1)!.payload, {});
    expect(a).toMatchObject({
      decision: 'void',
      note: 'จบใน 1.5 วิ',
      run_score_before: 750,
      run_score: 380,
      gp_reversed: 100,
      card_before: { step: 10, atk: 2000, tier: 'legend' },
      card: { step: 6, atk: 1000 },
    });
    // the player's GP history shows the reversal with its note
    const hist = (await agent.get('/api/me/gp-ledger').expect(200)).body;
    expect(JSON.stringify(hist)).toContain('ตัดคะแนนผลเล่นที่ผิดปกติ');
    const done = (await ad.get('/api/admin/review/done').expect(200)).body.items[0];
    expect(done).toMatchObject({ kind: 'play', decision: 'void', name: me.nickname, note: 'จบใน 1.5 วิ' });
  });

  it('void the only result: card to step 0 of the mode; never below a 0 balance (rest reported uncollected)', async () => {
    await resetPlayerData();
    const ad = await newStaff();
    const { agent, me, runId } = await paidSolo(app);
    const t5 = await checkinToken(agent, 5);
    const cheat = (
      await agent
        .post('/api/plays')
        .send(playBody(t5, 'pipes', pipes(5), { duration_ms: 1500 }))
        .expect(200)
    ).body; // +200 GP
    // the player already spent most of it (checkin 20 + play 200 = 220 → 50 left)
    await db().query(
      "INSERT INTO gp_ledger (user_id, delta, reason, ref_type, note) VALUES (?, -170, 'redeem', 'test', 'spent')",
      [me.id],
    );
    expect(await ledgerSum(me.id)).toBe(50);
    const v = (await ad.post(`/api/admin/review/plays/${cheat.play_id}`).send({ decision: 'void' }).expect(200)).body;
    expect(v).toMatchObject({
      run_score: 0,
      gp_reversed: 50,
      gp_uncollected: 150,
      card: { step: 0, atk: atkFor(0, 'medium', s.atk_table), tier: 'seedling' },
    });
    expect(await expectBalance(me.id, agent)).toBe(0);
    expect(await one(db(), 'SELECT best_play_id, best_step FROM user_cards WHERE id = ?', [cheat.card_id])).toEqual({
      best_play_id: null,
      best_step: 0,
    });
    expect(await one(db(), 'SELECT run_score FROM runs WHERE id = ?', [runId])).toEqual({ run_score: 0 });
    expect(json<any>((await auditRows('review_play')).at(-1)!.payload, {})).toMatchObject({
      gp_reversed: 50,
      gp_uncollected: 150,
    });
  });

  it('void the result that completed the run: complete + perfect bonuses taken back, completed_at cleared; held off the board until then', async () => {
    await resetPlayerData();
    const ad = await newStaff();
    const { agent, me, runId } = await paidSolo(app);
    let cheatId = 0;
    for (let st = 1; st <= 10; st++) {
      const token = await checkinToken(agent, st);
      const fb = await pinnedFallback(st, 10);
      const body = playBody(token, fb.game, fb.raw, {
        is_fallback: true,
        duration_ms: st === 3 ? 1500 : 60_000,
      });
      const r = (await agent.post('/api/plays').send(body).expect(200)).body;
      if (st === 3) {
        expect(r.flagged).toBe(true);
        cheatId = r.play_id;
      }
    }
    expect(
      await one(db(), 'SELECT status, run_score, completed_at IS NOT NULL AS done FROM runs WHERE id = ?', [runId]),
    ).toEqual({
      status: 'completed',
      run_score: 6750,
      done: 1,
    });
    expect(await boardNames()).not.toContain(me.nickname); // a play of the run waits for review
    const bal = await expectBalance(me.id, agent);

    const v = (await ad.post(`/api/admin/review/plays/${cheatId}`).send({ decision: 'void' }).expect(200)).body;
    expect(v).toMatchObject({
      status: 'voided',
      run_score: 6000,
      gp_reversed: 200 + s.gp_sources.complete_bonus + s.gp_sources.perfect_bonus,
      gp_uncollected: 0,
      bonuses_reversed: ['complete_bonus', 'perfect_bonus'],
    });
    const rows = (await ledgerRows(me.id)).filter((r) => r.reason === 'staff_adjust');
    expect(rows.map((r) => [r.delta, r.ref_type, r.ref_id])).toEqual([
      [-200, 'play_void', cheatId],
      [-s.gp_sources.complete_bonus, 'void_complete_bonus', runId],
      [-s.gp_sources.perfect_bonus, 'void_perfect_bonus', runId],
    ]);
    expect(await expectBalance(me.id, agent)).toBe(bal - v.gp_reversed);
    expect(await one(db(), 'SELECT status, run_score, completed_at FROM runs WHERE id = ?', [runId])).toEqual({
      status: 'completed',
      run_score: 6000,
      completed_at: null,
    });
    expect((await board()).rows.find((x) => x.name === me.nickname)?.score).toBe(6000);
    expect((await agent.get('/api/me/run/current').expect(200)).body.run).toMatchObject({
      stations_done: 9,
      run_score: 6000,
    });
  });
});

describe('reported names', () => {
  it('nickname: list (grouped reports), keep → shown again; replace → random safe name; audited; 409 when nothing pending', async () => {
    await resetPlayerData();
    const login = `test_rev${++staffSeq}`;
    const ad = await staffAgent(app, login, 'staff');
    const sid = await staffId(login);
    const good = await paidSolo(app);
    const bad = await paidSolo(app);
    await db().query('UPDATE runs SET run_score = ? WHERE id IN (?, ?)', [5000, good.runId, bad.runId]);
    const r1 = await signUp(app);
    const r2 = await signUp(app);
    await r1.agent.post('/api/reports/nickname').send({ user_id: bad.me.id, reason: 'คำไม่สุภาพ' }).expect(200);
    setBangkokTime('10:20');
    await r2.agent.post('/api/reports/nickname').send({ user_id: bad.me.id, reason: 'คำไม่สุภาพ' }).expect(200);
    await r2.agent.post('/api/reports/nickname').send({ user_id: good.me.id }).expect(200);
    expect(await boardNames()).toEqual([]); // both hidden while reported (board cached now)

    const list = (await ad.get('/api/admin/review/names').expect(200)).body;
    expect(list.counts).toEqual({ plays: 0, names: 2 });
    expect(list.items).toHaveLength(2);
    expect(list.items[0]).toMatchObject({
      kind: 'user',
      id: bad.me.id,
      name: bad.me.nickname,
      group_kind: null,
      age_group: 'adult',
      status: 'reported',
      reports: 2,
      reporters: 2,
      reasons: ['คำไม่สุภาพ'],
      last_report_date: '2027-01-15',
      last_report_time: '10:20',
    });
    expect(list.items[1]).toMatchObject({ id: good.me.id, reports: 1, reasons: [] });

    // keep
    const k = (await ad.post(`/api/admin/review/names/user/${good.me.id}`).send({ decision: 'keep' }).expect(200)).body;
    expect(k).toEqual({
      ok: true,
      kind: 'user',
      id: good.me.id,
      status: 'ok',
      name: good.me.nickname,
      old_name: good.me.nickname,
      reports: 1,
      counts: { plays: 0, names: 1 },
    });
    expect(await boardNames()).toEqual([good.me.nickname]); // cache cleared
    expect(
      await one(db(), 'SELECT status, reviewed_by FROM name_reports WHERE reported_user = ?', [good.me.id]),
    ).toEqual({ status: 'kept', reviewed_by: sid });

    // replace
    const rep = (
      await ad
        .post(`/api/admin/review/names/user/${bad.me.id}`)
        .send({ decision: 'replace', note: 'คำหยาบ' })
        .expect(200)
    ).body;
    expect(rep).toMatchObject({
      kind: 'user',
      id: bad.me.id,
      status: 'replaced',
      old_name: bad.me.nickname,
      reports: 2,
      counts: { names: 0 },
    });
    expect(rep.name).not.toBe(bad.me.nickname);
    expect(rep.name).toMatch(/\d{2}$/);
    expect(await one(db(), 'SELECT nickname, nickname_status FROM users WHERE id = ?', [bad.me.id])).toEqual({
      nickname: rep.name,
      nickname_status: 'replaced',
    });
    expect(
      (await q(db(), 'SELECT status FROM name_reports WHERE reported_user = ?', [bad.me.id])).map((x: any) => x.status),
    ).toEqual(['replaced', 'replaced']);
    expect((await boardNames()).sort()).toEqual([good.me.nickname, rep.name].sort());

    const audits = await auditRows('review_name');
    expect(audits.map((a) => a.target)).toEqual([`user:${good.me.id}`, `user:${bad.me.id}`]);
    expect(json<any>(audits[1].payload, {})).toMatchObject({
      decision: 'replace',
      old_name: bad.me.nickname,
      new_name: rep.name,
      reports: 2,
      note: 'คำหยาบ',
    });
    expect(audits[1].actor_id).toBe(sid);

    const done = (await ad.get('/api/admin/review/done').expect(200)).body;
    expect(done.paging.total).toBe(audits.length + (await auditRows('review_play')).length);
    expect(done.items[0]).toMatchObject({
      kind: 'user',
      decision: 'replace',
      name: rep.name,
      old_name: bad.me.nickname,
      reasons: ['คำไม่สุภาพ'],
      by: `ทดสอบ ${login}`,
      note: 'คำหยาบ',
    });
    expect(done.items[1]).toMatchObject({ kind: 'user', decision: 'keep', name: good.me.nickname, old_name: null });

    expect(
      (await ad.post(`/api/admin/review/names/user/${bad.me.id}`).send({ decision: 'keep' }).expect(409)).body.error
        .code,
    ).toBe('NOTHING_PENDING');
  });

  it('group name: replace gives "ทีม…" and status replaced', async () => {
    await resetPlayerData();
    const ad = await newStaff();
    const host = await signUp(app);
    const g = await buyGroup(app, host.agent, 'team', 2, 'ทีมใบไม้');
    const rep = await signUp(app);
    await rep.agent.post('/api/reports/nickname').send({ group_id: g.group.id, reason: 'ชื่อไม่เหมาะสม' }).expect(200);
    const list = (await ad.get('/api/admin/review/names').expect(200)).body;
    expect(list.items[0]).toMatchObject({
      kind: 'group',
      id: g.group.id,
      name: 'ทีมใบไม้',
      group_kind: 'team',
      age_group: null,
      reports: 1,
      reasons: ['ชื่อไม่เหมาะสม'],
    });
    const r = (await ad.post(`/api/admin/review/names/group/${g.group.id}`).send({ decision: 'replace' }).expect(200))
      .body;
    expect(r.name.startsWith('ทีม')).toBe(true);
    expect(await one(db(), 'SELECT group_name, name_status FROM player_groups WHERE id = ?', [g.group.id])).toEqual({
      group_name: r.name,
      name_status: 'replaced',
    });
  });

  const reported = async (nickname: string) => {
    const p = await signUp(app, { nickname });
    const by = await signUp(app);
    await by.agent.post('/api/reports/nickname').send({ user_id: p.me.id, reason: 'คำไม่สุภาพ' }).expect(200);
    return p;
  };

  it('staff see a suggested name first, and exactly that name is given and told to the player', async () => {
    await resetPlayerData();
    const ad = await newStaff('staff');
    const p = await reported('นนท์');
    const suggest = async (kind: string) =>
      (await ad.get(`/api/admin/review/names/suggest?kind=${kind}`).expect(200)).body.name as string;
    const name = await suggest('user');
    expect(isRandomNickname(name)).toBe(true);
    expect(await suggest('team')).toMatch(/^ทีม/);
    expect(await suggest('school')).toMatch(/^กลุ่ม/);
    expect((await p.agent.get('/api/me').expect(200)).body.rename_notice).toBe(false);
    const url = `/api/admin/review/names/user/${p.me.id}`;
    expect((await ad.post(url).send({ decision: 'replace', name }).expect(200)).body.name).toBe(name);
    expect((await p.agent.get('/api/me').expect(200)).body).toMatchObject({ nickname: name, rename_notice: true });
  });

  it('a name staff made up, or one meant for the other kind, is refused and nothing changes', async () => {
    await resetPlayerData();
    const ad = await newStaff('staff');
    const p = await reported('ต้นกล้า');
    const host = await signUp(app);
    const g = await buyGroup(app, host.agent, 'team', 2, 'ทีมใบไม้');
    await p.agent.post('/api/reports/nickname').send({ group_id: g.group.id }).expect(200);
    const send = (kind: string, id: number, name: string) =>
      ad.post(`/api/admin/review/names/${kind}/${id}`).send({ decision: 'replace', name }).expect(400);
    for (const name of ['คนขี้โกง', 'นักสะสมเฟิน420', 'ทีมนักสะสมเฟิน42'])
      expect((await send('user', p.me.id, name)).body.error.code).toBe('NAME_NOT_SUGGESTED');
    for (const name of ['นักสะสมเฟิน42', 'กลุ่มนักสะสมเฟิน42', 'ทีมอะไรก็ได้'])
      expect((await send('group', g.group.id, name)).body.error.code).toBe('NAME_NOT_SUGGESTED');
    expect(await one(db(), 'SELECT nickname, rename_notice_at FROM users WHERE id = ?', [p.me.id])).toEqual({
      nickname: 'ต้นกล้า',
      rename_notice_at: null,
    });
    expect((await ad.get('/api/admin/review/counts').expect(200)).body.names).toBe(2);
    const team = 'ทีมนักสะสมเฟิน42';
    const ok = await ad
      .post(`/api/admin/review/names/group/${g.group.id}`)
      .send({ decision: 'replace', name: team })
      .expect(200);
    expect(ok.body.name).toBe(team);
    expect((await host.agent.get('/api/me').expect(200)).body.rename_notice).toBe(false);
  });

  it('a kept name tells the player nothing, and a deleted player no longer waits for review', async () => {
    await resetPlayerData();
    const ad = await newStaff('staff');
    const kept = await reported('มะลิวัลย์');
    const left = await reported('ใบเตยหอม');
    await ad.post(`/api/admin/review/names/user/${kept.me.id}`).send({ decision: 'keep' }).expect(200);
    expect((await kept.agent.get('/api/me').expect(200)).body.rename_notice).toBe(false);
    await left.agent.delete('/api/me').expect(200);
    expect((await ad.get('/api/admin/review/names').expect(200)).body.items).toEqual([]);
  });

  it('random safe names: settings.nickname_words when given (unsafe words dropped), else the shared list', () => {
    const seq = (xs: number[]) => {
      let i = 0;
      return () => xs[i++ % xs.length];
    };
    const withWords = { ...s, nickname_words: { adj: ['นักเดิน', 'fuck'], noun: ['ป่า'] } } as unknown as Settings;
    expect(randomSafeName(withWords, 'user', null, seq([0, 0, 0]))).toBe('นักเดินป่า10');
    expect(randomSafeName(withWords, 'group', 'school', seq([0, 0, 0.99]))).toBe('กลุ่มนักเดินป่า99');
    expect(randomSafeName(s, 'user', null, seq([0, 0, 0]))).toBe('นักสำรวจใบไม้10');
  });
});

describe('the review summary and the finished list', () => {
  const clearDecisions = () => db().query("DELETE FROM audit_log WHERE action IN ('review_play', 'review_name')");

  it('counts what waits, names the oldest one and counts the decisions of the Bangkok day', async () => {
    await resetPlayerData();
    await clearDecisions();
    const ad = await newStaff('staff');
    const summary = async () => (await ad.get('/api/admin/review/summary').expect(200)).body;
    expect(await summary()).toEqual({ waiting: 0, oldest: null, done_today: 0 });

    const a = await signUp(app, { nickname: 'มะลิ' });
    const b = await signUp(app, { nickname: 'นนท์' });
    await a.agent.post('/api/reports/nickname').send({ user_id: b.me.id }).expect(200);
    await db().query("UPDATE name_reports SET created_at = '2027-01-15 02:00:00.000'");
    expect(await summary()).toEqual({
      waiting: 1,
      oldest: { kind: 'user', name: 'นนท์', at: '2027-01-15T02:00:00.000Z' },
      done_today: 0,
    });

    const { agent, me } = await paidSolo(app);
    const token = await checkinToken(agent, 5);
    const play = await agent
      .post('/api/plays')
      .send(playBody(token, 'pipes', pipes(5), { duration_ms: 1500 }))
      .expect(200);
    await db().query("UPDATE plays SET created_at = '2027-01-15 01:30:00.000' WHERE id = ?", [play.body.play_id]);
    expect(await summary()).toEqual({
      waiting: 2,
      oldest: { kind: 'play', name: me.nickname, at: '2027-01-15T01:30:00.000Z' },
      done_today: 0,
    });

    await ad.post(`/api/admin/review/plays/${play.body.play_id}`).send({ decision: 'ok' }).expect(200);
    await ad.post(`/api/admin/review/names/user/${b.me.id}`).send({ decision: 'keep' }).expect(200);
    expect(await summary()).toEqual({ waiting: 0, oldest: null, done_today: 2 });
    setBangkokTime('00:05', '2027-01-16');
    expect((await summary()).done_today).toBe(0);
  });

  it('the finished list mixes scores and names, newest first, 20 a page, and hides a deleted player', async () => {
    await clearDecisions();
    const gone = await signUp(app, { nickname: 'ลาก่อน' });
    await gone.agent.delete('/api/me').expect(200);
    for (let i = 1; i <= 21; i++) {
      const name = { kind: 'user', id: gone.me.id, decision: 'keep', old_name: `ก${i}`, new_name: `ก${i}` };
      const play = { decision: 'ok', user_id: gone.me.id, flags: 'too_fast,tap_rate' };
      await db().query("INSERT INTO audit_log (actor_type, action, target, payload) VALUES ('staff', ?, ?, ?)", [
        i % 2 ? 'review_name' : 'review_play',
        `x:${i}`,
        JSON.stringify(i % 2 ? name : play),
      ]);
    }
    const ad = await newStaff('staff');
    const first = (await ad.get('/api/admin/review/done').expect(200)).body;
    expect([first.items.length, first.paging.total]).toEqual([20, 21]);
    expect(first.items[0]).toMatchObject({ kind: 'user', name: 'ผู้เล่นที่ลบบัญชี', old_name: null, by: null });
    expect(first.items[1]).toMatchObject({
      kind: 'play',
      name: 'ผู้เล่นที่ลบบัญชี',
      station_id: null,
      flags: ['too_fast', 'tap_rate'],
    });
    expect((await ad.get('/api/admin/review/done?page=2').expect(200)).body.items).toHaveLength(1);
  });
});
