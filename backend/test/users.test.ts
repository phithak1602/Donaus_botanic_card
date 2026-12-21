// Phase 1 · players: GET/PATCH/DELETE /me.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { closePool, exec, getPool, one, q } from '../src/db';
import { now } from '../src/lib/time';
import {
  type Agent,
  pinVerify,
  setPhonePin,
  resetClock,
  resetPlayerData,
  setBangkokTime,
  signUp,
  insertUser,
  newPhone,
} from './helpers';

const app = createApp();

beforeAll(resetPlayerData);
beforeEach(() => setBangkokTime('10:00'));
afterEach(resetClock);
afterAll(() => closePool());

describe('GET /me', () => {
  it('401 NO_SESSION without a cookie or with a forged one', async () => {
    expect((await request(app).get('/api/me').expect(401)).body.error.code).toBe('NO_SESSION');
    const r = await request(app).get('/api/me').set('Cookie', 'bcq_player=abc.def.ghi').expect(401);
    expect(r.body.error.code).toBe('NO_SESSION');
  });

  it('gp_balance is the ledger sum', async () => {
    const { agent, me } = await signUp(app);
    await getPool().query("INSERT INTO gp_ledger (user_id, delta, reason) VALUES (?, 20, 'checkin'), (?, 55, 'play')", [
      me.id,
      me.id,
    ]);
    expect((await agent.get('/api/me').expect(200)).body.gp_balance).toBe(75);
  });
});

describe('PATCH /me', () => {
  it('changes nickname + locale and merges prefs', async () => {
    const { agent } = await signUp(app, { nickname: 'ใบบัว' });
    await agent
      .patch('/api/me')
      .send({ prefs: { text_size: 'large', sound: false } })
      .expect(200);
    const r = await agent
      .patch('/api/me')
      .send({ nickname: 'บัวหลวง', locale: 'zh', prefs: { high_contrast: true } })
      .expect(200);
    expect(r.body).toMatchObject({
      nickname: 'บัวหลวง',
      locale: 'zh',
      prefs: { text_size: 'large', sound: false, high_contrast: true },
    });
  });

  it('re-checks the nickname and rejects unknown prefs', async () => {
    const { agent } = await signUp(app);
    expect((await agent.patch('/api/me').send({ nickname: 'shit happens' }).expect(400)).body.error.code).toBe(
      'NICKNAME_NOT_ALLOWED',
    );
    expect(
      (
        await agent
          .patch('/api/me')
          .send({ prefs: { evil: 1 } })
          .expect(400)
      ).body.error.code,
    ).toBe('VALIDATION');
    expect((await agent.patch('/api/me').send({ locale: 'fr' }).expect(400)).body.error.code).toBe('VALIDATION');
  });
});

describe('the notice after staff changed the nickname', () => {
  const renamed = async () => {
    const p = await signUp(app, { nickname: 'ชื่อเดิม' });
    await exec(getPool(), "UPDATE users SET nickname = 'นักสะสมเฟิน42', rename_notice_at = ? WHERE id = ?", [
      now(),
      p.me.id,
    ]);
    return p;
  };
  const notice = async (p: { agent: Agent }) => (await p.agent.get('/api/me').expect(200)).body.rename_notice;

  it('is told on GET /me until the player accepts the new name, and accepting twice is fine', async () => {
    const p = await renamed();
    expect(await notice(p)).toBe(true);
    expect(await notice(p)).toBe(true);
    await p.agent.post('/api/me/rename-notice/ack').expect(200, { ok: true });
    await p.agent.post('/api/me/rename-notice/ack').expect(200, { ok: true });
    expect(await notice(p)).toBe(false);
  });

  it('goes away when the player picks a name, and stays when another setting changes or the name is refused', async () => {
    const p = await renamed();
    expect((await p.agent.patch('/api/me').send({ locale: 'en' }).expect(200)).body.rename_notice).toBe(true);
    await p.agent.patch('/api/me').send({ nickname: 'shit happens' }).expect(400);
    expect(await notice(p)).toBe(true);
    expect((await p.agent.patch('/api/me').send({ nickname: 'บัวหลวง' }).expect(200)).body).toMatchObject({
      nickname: 'บัวหลวง',
      rename_notice: false,
    });
  });

  it('is never set for a new player and needs a player session to accept', async () => {
    expect(await notice(await signUp(app))).toBe(false);
    await request(app).post('/api/me/rename-notice/ack').expect(401);
  });
});

describe('DELETE /me', () => {
  it('anonymises personal data, keeps ledger rows, signs out', async () => {
    const { agent, me, phone } = await signUp(app, { nickname: 'ลบฉัน' });
    await getPool().query("INSERT INTO gp_ledger (user_id, delta, reason) VALUES (?, 20, 'checkin')", [me.id]);
    await agent
      .patch('/api/me')
      .send({ prefs: { sound: false } })
      .expect(200);
    expect((await agent.delete('/api/me').expect(200)).body).toEqual({ ok: true });
    await agent.get('/api/me').expect(401);
    const row = await one<any>(
      getPool(),
      'SELECT nickname, phone, prefs, deleted_at, phone_verified_at FROM users WHERE id = ?',
      [me.id],
    );
    expect(row.nickname).toBe('ผู้เล่นที่ลบบัญชี');
    expect(row.phone).toBe('');
    expect(row.prefs).toBeNull();
    expect(row.deleted_at).not.toBeNull();
    expect(row.phone_verified_at).toBeNull();
    expect(await q(getPool(), 'SELECT id FROM gp_ledger WHERE user_id = ?', [me.id])).toHaveLength(1);
    expect(await q(getPool(), 'SELECT id FROM otp_codes WHERE phone = ?', [phone])).toHaveLength(0);
    // the phone is free again: its PIN went with its last player, a new sign-up starts fresh
    expect(await q(getPool(), 'SELECT phone FROM phone_pins WHERE phone = ?', [phone])).toHaveLength(0);
    const v = await request(app).post('/api/auth/pin/register').send({ phone, pin: '730591' });
    expect(v.body).toEqual({ kind: 'new', existing: 0 });
  });

  it('a deleted player is no longer offered on a shared phone', async () => {
    const phone = newPhone();
    await insertUser(phone, 'พี่');
    await setPhonePin(phone);
    const { agent, me } = await signUp(app, { phone, nickname: 'น้อง' });
    await agent.delete('/api/me').expect(200);
    const v = await pinVerify(request.agent(app), phone);
    expect(v.body.kind).toBe('session');
    expect(v.body.player.id).not.toBe(me.id);
  });
});
