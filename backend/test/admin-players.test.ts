import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { zonedTimeToUtc } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, exec, getPool, json, one, q } from '../src/db';
import { ipLock } from '../src/modules/auth/pin';
import { addMinutes, now } from '../src/lib/time';
import {
  type Agent,
  insertUser,
  newPhone,
  pinVerify,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
  setPhonePin,
  signUp,
  staffAgent,
} from './helpers';

const app = createApp();

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
});
beforeEach(() => {
  setBangkokTime('10:00');
  ipLock.clear();
});
afterEach(resetClock);
afterAll(() => closePool());

describe('GET /admin/phone-pins?phone=', () => {
  it('needs a staff session', async () => {
    await request(app).get('/api/admin/phone-pins').query({ phone: newPhone() }).expect(401);
  });

  it('staff and admin both look up a phone: players, PIN state, masked number', async () => {
    const { phone } = await signUp(app, { nickname: 'ใบเตย' });
    for (const [login, role] of [
      ['test_desk1', 'staff'],
      ['test_boss1', 'admin'],
    ] as const) {
      const agent = await staffAgent(app, login, role);
      const r = await agent.get('/api/admin/phone-pins').query({ phone }).expect(200);
      expect(r.body.phone_masked).toBe(`${phone.slice(0, 2)}x-xxx-${phone.slice(-4)}`);
      expect(r.body.pin).toBe('set');
      expect(r.body.locked_until).toBeNull();
      expect(r.body.players).toHaveLength(1);
      expect(r.body.players[0]).toMatchObject({ nickname: 'ใบเตย', age_group: 'adult', cards: 0 });
      expect(JSON.stringify(r.body)).not.toContain(phone);
    }
  });

  it('shows a locked phone with the time it opens', async () => {
    const { phone } = await signUp(app);
    const until = addMinutes(now(), 40);
    await exec(getPool(), 'UPDATE phone_pins SET locked_until = ? WHERE phone = ?', [until, phone]);
    const agent = await staffAgent(app, 'test_desk2', 'staff');
    const r = await agent.get('/api/admin/phone-pins').query({ phone }).expect(200);
    expect(r.body.pin).toBe('locked');
    expect(new Date(r.body.locked_until).getTime()).toBe(until.getTime());
  });

  it('a malformed phone → 400 PHONE_INVALID; an unknown phone → 404', async () => {
    const agent = await staffAgent(app, 'test_desk3', 'staff');
    expect((await agent.get('/api/admin/phone-pins').query({ phone: '12ab' }).expect(400)).body.error.code).toBe(
      'PHONE_INVALID',
    );
    await agent
      .get('/api/admin/phone-pins')
      .query({ phone: ['0811111111', '0822222222'] })
      .expect(400);
    await agent.get('/api/admin/phone-pins').query({ phone: newPhone() }).expect(404);
  });
});

describe('POST /admin/phone-pins/reset', () => {
  it('issues a 6-digit code once, clears the lock, the old PIN stops, audit has no code and a masked phone', async () => {
    const { phone } = await signUp(app);
    await exec(getPool(), 'UPDATE phone_pins SET locked_until = ? WHERE phone = ?', [addMinutes(now(), 30), phone]);
    const agent = await staffAgent(app, 'test_desk4', 'staff');
    const r = await agent.post('/api/admin/phone-pins/reset').send({ phone }).expect(200);
    expect(r.body.temp_code).toMatch(/^\d{6}$/);
    expect(r.body.cleared).toBe(false);
    const left = new Date(r.body.expires_at).getTime() - now().getTime();
    expect(left).toBeGreaterThan(14 * 60_000);
    expect(left).toBeLessThanOrEqual(15 * 60_000);
    const look = await agent.get('/api/admin/phone-pins').query({ phone }).expect(200);
    expect(look.body.pin).toBe('none');
    expect((await pinVerify(request.agent(app), phone, r.body.temp_code)).body).toEqual({ kind: 'set_pin' });
    const logs = await q<{ action: string; target: string; payload: string | null }>(
      getPool(),
      "SELECT action, target, payload FROM audit_log WHERE action = 'player.pin_reset'",
    );
    expect(logs).toHaveLength(1);
    expect(logs[0].target).toBe(`phone:${phone.slice(0, 2)}x-xxx-${phone.slice(-4)}`);
    expect(JSON.stringify(logs[0].payload ?? null)).not.toContain(r.body.temp_code);
    expect(String(logs[0].target)).not.toContain(phone);
  });

  it('a phone with a PIN but no player: the PIN row is removed, no code', async () => {
    const phone = newPhone();
    await setPhonePin(phone);
    const agent = await staffAgent(app, 'test_desk5', 'staff');
    const look = await agent.get('/api/admin/phone-pins').query({ phone }).expect(200);
    expect(look.body.players).toHaveLength(0);
    expect(look.body.pin).toBe('set');
    const r = await agent.post('/api/admin/phone-pins/reset').send({ phone }).expect(200);
    expect(r.body).toEqual({ temp_code: null, expires_at: null, cleared: true });
    expect(await one(getPool(), 'SELECT phone FROM phone_pins WHERE phone = ?', [phone])).toBeNull();
  });

  it('an unknown phone → 404, a bad phone → 400, no staff session → 401', async () => {
    const agent = await staffAgent(app, 'test_desk6', 'staff');
    await agent.post('/api/admin/phone-pins/reset').send({ phone: newPhone() }).expect(404);
    expect((await agent.post('/api/admin/phone-pins/reset').send({ phone: 'x' }).expect(400)).body.error.code).toBe(
      'PHONE_INVALID',
    );
    await request(app).post('/api/admin/phone-pins/reset').send({ phone: newPhone() }).expect(401);
  });
});

const day = (time: string, date = '2027-01-15') => zonedTimeToUtc(date, time, 'Asia/Bangkok');

let orderSeq = 0;
async function insertRun(userId: number, date: string, time: string, status = 'completed') {
  const at = day(time, date);
  const season = (await one<{ id: number }>(getPool(), 'SELECT id FROM seasons ORDER BY id LIMIT 1'))!.id;
  const order = await exec(
    getPool(),
    `INSERT INTO orders (order_code, buyer_user_id, kind, age_price, play_mode, price_each, amount, method, status, created_at)
     VALUES (?, ?, 'solo', 'adult', 'medium', 0, 0, 'free', 'paid', ?)`,
    [`T${++orderSeq}`, userId, at],
  );
  await exec(
    getPool(),
    `INSERT INTO runs (user_id, order_id, season_id, play_mode, play_date, started_at, valid_until, status)
     VALUES (?, ?, ?, 'medium', ?, ?, ?, ?)`,
    [userId, order.insertId, season, date, at, at, status],
  );
}

const addLedger = (userId: number, delta: number) =>
  exec(getPool(), "INSERT INTO gp_ledger (user_id, delta, reason) VALUES (?, ?, 'play')", [userId, delta]);
const auditOf = (action: string) =>
  q<{ actor_id: number; target: string; payload: unknown }>(
    getPool(),
    'SELECT actor_id, target, payload FROM audit_log WHERE action = ? ORDER BY id',
    [action],
  );

describe('GET /admin/players', () => {
  let staff: Agent;
  const list = async (query: Record<string, string | number>, status = 200) =>
    (await staff.get('/api/admin/players').query(query).expect(status)).body;
  const names = (body: { rows: { nickname: string }[] }) => body.rows.map((r) => r.nickname);
  beforeAll(async () => {
    staff = await staffAgent(app, 'test_list1', 'staff');
  });
  beforeEach(() => resetPlayerData());

  it('lists everyone by the last play, never-played last, with the last play, GP and a masked phone', async () => {
    const parent = newPhone();
    const early = await insertUser(parent, 'น้ำฝน');
    const late = await insertUser(newPhone(), 'ภูผา');
    const never = await insertUser(parent, 'ใบบัว', 'under15');
    await insertRun(early, '2026-12-20', '18:00');
    await insertRun(late, '2027-01-15', '08:10');
    await insertRun(early, '2027-01-15', '09:00', 'refunded');
    await addLedger(late, 300);
    await addLedger(late, -50);
    const r = await list({});
    expect(r).toMatchObject({ scope: 'all', q: '', page: 1, per_page: 20, total: 3, gp_adjust_max: 5000 });
    expect(r.rows).toEqual([
      expect.objectContaining({
        id: late,
        nickname: 'ภูผา',
        gp: 250,
        runs: 1,
        last_play_at: day('08:10').toISOString(),
        phone_players: 1,
      }),
      expect.objectContaining({
        id: early,
        gp: 0,
        runs: 1,
        last_play_at: day('18:00', '2026-12-20').toISOString(),
        phone_masked: `${parent.slice(0, 2)}x-xxx-${parent.slice(-4)}`,
        phone_players: 2,
      }),
      expect.objectContaining({ id: never, age_group: 'under15', runs: 0, last_play_at: null, phone_players: 2 }),
    ]);
    expect(JSON.stringify(r)).not.toContain(parent);
  });

  it('today keeps only the players with a run of today that was not refunded', async () => {
    const a = await insertUser(newPhone(), 'วันนี้');
    const b = await insertUser(newPhone(), 'เมื่อวาน');
    const c = await insertUser(newPhone(), 'คืนเงิน');
    await insertRun(a, '2027-01-15', '08:00');
    await insertRun(a, '2027-01-15', '09:00');
    await insertRun(b, '2027-01-14', '08:00');
    await insertRun(c, '2027-01-15', '08:30', 'refunded');
    const r = await list({ scope: 'today' });
    expect(names(r)).toEqual(['วันนี้']);
    expect(r).toMatchObject({ scope: 'today', total: 1 });
    expect(r.rows[0]).toMatchObject({ runs: 2, last_play_at: day('09:00').toISOString() });
  });

  it('searches a full phone, the last 4 digits, and a nickname whose % and _ are plain letters', async () => {
    await insertUser('0811114321', 'ลด100%');
    await insertUser('0822224321', 'ลด100บาท');
    await insertUser('0833339999', 'a_b');
    await insertUser('0844448888', 'axb');
    expect(names(await list({ q: '081-111-4321' }))).toEqual(['ลด100%']);
    expect(names(await list({ q: '4321' }))).toEqual(['ลด100บาท', 'ลด100%']);
    expect(names(await list({ q: '08x-xxx-9999' }))).toEqual(['a_b']);
    expect(names(await list({ q: '100%' }))).toEqual(['ลด100%']);
    expect(names(await list({ q: 'a_b' }))).toEqual(['a_b']);
    expect(await list({ q: 'ไม่มีคนนี้' })).toMatchObject({ total: 0, rows: [] });
    expect(names(await list({ q: '4321', scope: 'today' }))).toEqual([]);
  });

  it('gives 20 a page, an empty page past the end, and refuses a page below 1', async () => {
    for (let i = 1; i <= 21; i++) await insertUser(newPhone(), `คนที่${i}`);
    const first = await list({ page: 1 });
    expect([first.rows.length, first.total, first.rows[0].nickname]).toEqual([20, 21, 'คนที่21']);
    expect(names(await list({ page: 2 }))).toEqual(['คนที่1']);
    expect(await list({ page: 3 })).toMatchObject({ total: 21, rows: [] });
    const wrong: [string, string | number][] = [
      ['page', 0],
      ['page', 'x'],
      ['scope', 'week'],
      ['q', 'ก'.repeat(61)],
    ];
    for (const [key, value] of wrong) await list({ [key]: value }, 400);
  });

  it('never lists a deleted player', async () => {
    const id = await insertUser(newPhone(), 'ไปแล้ว');
    await exec(getPool(), 'UPDATE users SET deleted_at = ? WHERE id = ?', [now(), id]);
    expect((await list({})).total).toBe(0);
    expect((await list({ q: 'ไปแล้ว' })).total).toBe(0);
  });

  it('the summary counts live players, sign-ups by Bangkok day, children, unspent GP and waiting codes', async () => {
    const summary = async () => (await staff.get('/api/admin/players/summary').expect(200)).body;
    expect(await summary()).toEqual({
      total: 0,
      new_today: 0,
      new_yesterday: 0,
      under15: 0,
      gp_unused: 0,
      temp_codes: 0,
    });
    const signedUp = async (name: string, at: Date, age: 'adult' | 'under15' = 'adult') => {
      const id = await insertUser(newPhone(), name, age);
      await exec(getPool(), 'UPDATE users SET created_at = ? WHERE id = ?', [at, id]);
      return id;
    };
    const a = await signedUp('ก', day('00:00'));
    await signedUp('ข', day('23:59', '2027-01-14'), 'under15');
    await signedUp('ค', day('23:59', '2027-01-13'));
    const gone = await signedUp('ง', day('09:00'));
    await addLedger(a, 500);
    await addLedger(a, -120);
    await addLedger(gone, 900);
    await exec(getPool(), 'UPDATE users SET deleted_at = ? WHERE id = ?', [now(), gone]);
    await staff.post(`/api/admin/players/${a}/temp-pin`).expect(200);
    expect(await summary()).toEqual({
      total: 3,
      new_today: 1,
      new_yesterday: 1,
      under15: 1,
      gp_unused: 380,
      temp_codes: 1,
    });
    setBangkokTime('10:16');
    expect((await summary()).temp_codes).toBe(0);
  });
});

describe('POST /admin/players/:id/temp-pin', () => {
  it('gives a code that opens the phone, with an audit row that holds neither the code nor the phone', async () => {
    const { phone, me } = await signUp(app);
    const agent = await staffAgent(app, 'test_pin1', 'staff');
    const before = (await auditOf('player.pin_reset')).length;
    const r = (await agent.post(`/api/admin/players/${me.id}/temp-pin`).expect(200)).body;
    expect(r).toEqual({ temp_code: expect.stringMatching(/^\d{6}$/), expires_at: expect.any(String) });
    const left = new Date(r.expires_at).getTime() - now().getTime();
    expect(left).toBeGreaterThan(14 * 60_000);
    expect(left).toBeLessThanOrEqual(15 * 60_000);
    expect((await pinVerify(request.agent(app), phone, r.temp_code)).body).toEqual({ kind: 'set_pin' });
    const rows = await auditOf('player.pin_reset');
    expect(rows).toHaveLength(before + 1);
    expect(rows.at(-1)!.target).toBe(`phone:${phone.slice(0, 2)}x-xxx-${phone.slice(-4)}`);
    expect(JSON.stringify(rows.at(-1))).not.toContain(r.temp_code);
    expect(JSON.stringify(rows.at(-1))).not.toContain(phone);
  });

  it('an unknown or deleted player gets no code', async () => {
    const agent = await staffAgent(app, 'test_pin2', 'staff');
    const { agent: player, me } = await signUp(app);
    await player.delete('/api/me').expect(200);
    for (const id of [me.id, 999999])
      expect((await agent.post(`/api/admin/players/${id}/temp-pin`).expect(404)).body.error.code).toBe(
        'PLAYER_NOT_FOUND',
      );
    await agent.post('/api/admin/players/abc/temp-pin').expect(400);
  });

  it('a staff account that was switched off can no longer look up or reset a PIN', async () => {
    const { phone } = await signUp(app);
    const off = () => exec(getPool(), "UPDATE staff_users SET active = 0 WHERE login = 'test_pin3'");
    const looks = await staffAgent(app, 'test_pin3', 'staff');
    await off();
    await looks.get('/api/admin/phone-pins').query({ phone }).expect(401);
    const resets = await staffAgent(app, 'test_pin3', 'staff');
    await off();
    await resets.post('/api/admin/phone-pins/reset').send({ phone }).expect(401);
  });
});

describe('POST /admin/players/delete', () => {
  const personal = (id: number) =>
    one(
      getPool(),
      `SELECT nickname, nickname_status, phone, phone_verified_at, prefs, rename_notice_at, deleted_at IS NOT NULL AS gone
         FROM users WHERE id = ?`,
      [id],
    );

  it('removes the same personal data as deleting your own account and signs the player out', async () => {
    await resetPlayerData();
    const own = await signUp(app, { nickname: 'ลบเอง' });
    const byStaff = await signUp(app, { nickname: 'โดนลบ' });
    const reporter = await signUp(app);
    for (const p of [own, byStaff]) {
      await p.agent
        .patch('/api/me')
        .send({ prefs: { sound: false } })
        .expect(200);
      await reporter.agent.post('/api/reports/nickname').send({ user_id: p.me.id, reason: 'คำไม่สุภาพ' }).expect(200);
      await exec(getPool(), 'UPDATE users SET rename_notice_at = ? WHERE id = ?', [now(), p.me.id]);
      await addLedger(p.me.id, 40);
    }
    const staff = await staffAgent(app, 'test_del1', 'staff');
    const r = await staff
      .post('/api/admin/players/delete')
      .send({ ids: [byStaff.me.id], reason: 'ผู้ปกครองขอลบข้อมูล' })
      .expect(200);
    expect(r.body).toEqual({ ok: true, deleted: 1 });
    await own.agent.delete('/api/me').expect(200);
    for (const p of [own, byStaff]) {
      expect(await personal(p.me.id)).toEqual({
        nickname: 'ผู้เล่นที่ลบบัญชี',
        nickname_status: 'ok',
        phone: '',
        phone_verified_at: null,
        prefs: null,
        rename_notice_at: null,
        gone: 1,
      });
      expect(await one(getPool(), 'SELECT phone FROM phone_pins WHERE phone = ?', [p.phone])).toBeNull();
      expect(await q(getPool(), 'SELECT id FROM name_reports WHERE reported_user = ?', [p.me.id])).toEqual([]);
      expect(await q(getPool(), 'SELECT delta FROM gp_ledger WHERE user_id = ?', [p.me.id])).toEqual([{ delta: 40 }]);
      await p.agent.get('/api/me').expect(401);
    }
    expect((await staff.get('/api/admin/review/counts').expect(200)).body.names).toBe(0);
  });

  it('writes one audit row per player with the reason, without the name or the phone', async () => {
    await resetPlayerData();
    const a = await signUp(app, { nickname: 'ชบาแดง' });
    const b = await signUp(app, { nickname: 'เฟินเขียว' });
    await addLedger(a.me.id, 70);
    const staff = await staffAgent(app, 'test_del2', 'staff');
    const before = (await auditOf('player.delete')).length;
    await staff
      .post('/api/admin/players/delete')
      .send({ ids: [b.me.id, a.me.id, a.me.id], reason: 'บัญชีซ้ำ' })
      .expect(200);
    const rows = (await auditOf('player.delete')).slice(before);
    expect(rows.map((r) => [r.target, json(r.payload, null)])).toEqual([
      [`user:${a.me.id}`, { reason: 'บัญชีซ้ำ', gp_left: 70 }],
      [`user:${b.me.id}`, { reason: 'บัญชีซ้ำ', gp_left: 0 }],
    ]);
    const me = await one<{ id: number }>(getPool(), "SELECT id FROM staff_users WHERE login = 'test_del2'");
    expect(rows.map((r) => r.actor_id)).toEqual([me!.id, me!.id]);
  });

  it('keeps the PIN of a phone while another player still uses it', async () => {
    await resetPlayerData();
    const phone = newPhone();
    const older = await insertUser(phone, 'พี่');
    const younger = await insertUser(phone, 'น้อง', 'under15');
    await setPhonePin(phone);
    const staff = await staffAgent(app, 'test_del3', 'staff');
    const pin = () => one(getPool(), 'SELECT phone FROM phone_pins WHERE phone = ?', [phone]);
    await staff
      .post('/api/admin/players/delete')
      .send({ ids: [younger], reason: 'ขอลบ' })
      .expect(200);
    expect(await pin()).not.toBeNull();
    await staff
      .post('/api/admin/players/delete')
      .send({ ids: [older], reason: 'ขอลบ' })
      .expect(200);
    expect(await pin()).toBeNull();
  });

  it('changes nothing when one of the players is missing or already deleted', async () => {
    await resetPlayerData();
    const stays = await insertUser(newPhone(), 'อยู่ต่อ');
    const gone = await insertUser(newPhone(), 'ไปก่อน');
    const staff = await staffAgent(app, 'test_del4', 'staff');
    const remove = (ids: number[]) => staff.post('/api/admin/players/delete').send({ ids, reason: 'ขอลบ' });
    await remove([gone]).expect(200);
    const before = (await auditOf('player.delete')).length;
    for (const other of [gone, 999999])
      expect((await remove([stays, other]).expect(404)).body.error.code).toBe('PLAYER_NOT_FOUND');
    expect(await personal(stays)).toMatchObject({ nickname: 'อยู่ต่อ', gone: 0 });
    expect(await auditOf('player.delete')).toHaveLength(before);
  });

  it('takes 1 to 50 players and always a reason', async () => {
    const id = await insertUser(newPhone(), 'ยังอยู่');
    const staff = await staffAgent(app, 'test_del5', 'staff');
    for (const body of [
      { ids: [], reason: 'ขอลบ' },
      { ids: Array.from({ length: 51 }, (_, i) => i + 1), reason: 'ขอลบ' },
      { ids: [id] },
      { ids: [id], reason: '  ' },
      { ids: [id], reason: 'ก'.repeat(256) },
      { ids: ['1 OR 1=1'], reason: 'ขอลบ' },
    ])
      await staff.post('/api/admin/players/delete').send(body).expect(400);
    expect(await personal(id)).toMatchObject({ gone: 0 });
  });
});
