// Phase 1 · auth: OTP request/verify, login / choose / register, select-player, logout.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { closePool, getPool, one } from '../src/db';
import { normalisePhone, maskPhone } from '../src/lib/phone';
import jwt from 'jsonwebtoken';
import { sign, verify, type PlayerClaims } from '../src/lib/auth';
import { config } from '../src/config';
import { claimTransfer } from '../src/modules/auth';
import { addMinutes, now, setClockOffsetForTests } from '../src/lib/time';
import { insertUser, newPhone, otpVerify, resetClock, resetPlayerData, setBangkokTime, signUp } from './helpers';

const app = createApp();

beforeAll(resetPlayerData);
beforeEach(() => setBangkokTime('10:00'));
afterEach(resetClock);
afterAll(() => closePool());

describe('phone numbers', () => {
  it('normalises Thai mobile formats', () => {
    expect(normalisePhone('0812345678')).toBe('0812345678');
    expect(normalisePhone('081-234-5678')).toBe('0812345678');
    expect(normalisePhone('+66812345678')).toBe('0812345678');
    expect(normalisePhone('+66 81 234 5678')).toBe('0812345678');
    expect(normalisePhone('66812345678')).toBe('0812345678');
    expect(normalisePhone('021234567')).toBeNull();
    expect(normalisePhone('08123')).toBeNull();
    expect(normalisePhone(12345)).toBeNull();
    expect(maskPhone('0812345678')).toBe('08x-xxx-5678');
  });
});

describe('POST /auth/otp', () => {
  it('stores a hashed code and returns dev_code with the mock SMS provider', async () => {
    const r = await request(app).post('/api/auth/otp').send({ phone: '081-111-2222' }).expect(200);
    expect(r.body).toMatchObject({ sent: true, expires_in: 300, resend_in: 60 });
    expect(r.body.dev_code).toMatch(/^\d{6}$/);
    const row = await one<{ phone: string; code_hash: string; expires_at: Date }>(
      getPool(),
      'SELECT phone, code_hash, expires_at FROM otp_codes WHERE phone = ? ORDER BY id DESC LIMIT 1',
      ['0811112222'],
    );
    expect(row?.code_hash).not.toContain(r.body.dev_code);
    expect(new Date(row!.expires_at).getTime() - now().getTime()).toBeGreaterThan(4 * 60_000);
  });

  it('rejects a non-mobile number', async () => {
    const r = await request(app).post('/api/auth/otp').send({ phone: '02-123-4567' }).expect(400);
    expect(r.body.error.code).toBe('PHONE_INVALID');
  });

  it('limits a phone to 3 codes per 10 minutes', async () => {
    const before = process.env.BCQ_DISABLE_RATE_LIMIT;
    process.env.BCQ_DISABLE_RATE_LIMIT = '0';
    try {
      const phone = newPhone();
      for (let i = 0; i < 3; i++) await request(app).post('/api/auth/otp').send({ phone }).expect(200);
      const r = await request(app).post('/api/auth/otp').send({ phone }).expect(429);
      expect(r.body.error.code).toBe('RATE_LIMITED');
      // same phone written another way is the same key
      await request(app).post('/api/auth/otp').send({ phone: '+66' + phone.slice(1) }).expect(429);
      // another phone is not affected
      await request(app).post('/api/auth/otp').send({ phone: newPhone() }).expect(200);
    } finally {
      process.env.BCQ_DISABLE_RATE_LIMIT = before;
    }
  });
});

describe('POST /auth/verify', () => {
  it('wrong code → OTP_INVALID, 5th wrong → OTP_TOO_MANY_ATTEMPTS, then even the right code fails', async () => {
    const phone = newPhone();
    const o = await request(app).post('/api/auth/otp').send({ phone }).expect(200);
    const wrong = o.body.dev_code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i++) {
      const r = await request(app).post('/api/auth/verify').send({ phone, code: wrong, intent: 'login' }).expect(400);
      expect(r.body.error.code).toBe('OTP_INVALID');
    }
    const fifth = await request(app).post('/api/auth/verify').send({ phone, code: wrong, intent: 'login' }).expect(400);
    expect(fifth.body.error.code).toBe('OTP_TOO_MANY_ATTEMPTS');
    const right = await request(app).post('/api/auth/verify').send({ phone, code: o.body.dev_code, intent: 'login' }).expect(400);
    expect(right.body.error.code).toBe('OTP_TOO_MANY_ATTEMPTS');
  });

  it('expired code → OTP_EXPIRED', async () => {
    const phone = newPhone();
    const o = await request(app).post('/api/auth/otp').send({ phone }).expect(200);
    setClockOffsetForTests(addMinutes(now(), 6).getTime() - Date.now());
    const r = await request(app).post('/api/auth/verify').send({ phone, code: o.body.dev_code, intent: 'login' }).expect(400);
    expect(r.body.error.code).toBe('OTP_EXPIRED');
  });

  it('a code works once', async () => {
    const phone = newPhone();
    const o = await request(app).post('/api/auth/otp').send({ phone }).expect(200);
    await request(app).post('/api/auth/verify').send({ phone, code: o.body.dev_code, intent: 'login' }).expect(200);
    const again = await request(app).post('/api/auth/verify').send({ phone, code: o.body.dev_code, intent: 'login' }).expect(400);
    expect(again.body.error.code).toBe('OTP_INVALID');
  });

  it('only the newest code counts', async () => {
    const phone = newPhone();
    const a = await request(app).post('/api/auth/otp').send({ phone }).expect(200);
    const b = await request(app).post('/api/auth/otp').send({ phone }).expect(200);
    if (a.body.dev_code !== b.body.dev_code) {
      await request(app).post('/api/auth/verify').send({ phone, code: a.body.dev_code, intent: 'login' }).expect(400);
    }
    await request(app).post('/api/auth/verify').send({ phone, code: b.body.dev_code, intent: 'login' }).expect(200);
  });

  it('login, unknown phone → new + pending cookie', async () => {
    const agent = request.agent(app);
    const r = await otpVerify(agent, newPhone(), 'login');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ kind: 'new', existing: 0 });
    expect(String(r.headers['set-cookie'])).toMatch(/bcq_pending=.*HttpOnly/i);
    expect(String(r.headers['set-cookie'])).not.toMatch(/bcq_player=/);
  });

  it('login with one player → session cookie + Me; phone_verified_at set', async () => {
    const phone = newPhone();
    const id = await insertUser(phone, 'ใบเตย');
    const agent = request.agent(app);
    const r = await otpVerify(agent, phone, 'login');
    expect(r.status).toBe(200);
    expect(r.body.kind).toBe('session');
    expect(r.body.player).toMatchObject({ id, nickname: 'ใบเตย', age_group: 'adult', locale: 'th', gp_balance: 0, prefs: {} });
    expect(r.body.player.phone_masked).toBe(`${phone.slice(0, 2)}x-xxx-${phone.slice(-4)}`);
    const me = await agent.get('/api/me').expect(200);
    expect(me.body.id).toBe(id);
    const row = await one<{ v: Date | null }>(getPool(), 'SELECT phone_verified_at AS v FROM users WHERE id = ?', [id]);
    expect(row?.v).not.toBeNull();
  });

  it('a player session lasts 24 hours, then the player signs in again', async () => {
    const phone = newPhone();
    await insertUser(phone, 'ใบบัว');
    const r = await otpVerify(request.agent(app), phone, 'login');
    const raw = r.headers['set-cookie'] as unknown as string[] | string | undefined;
    const cookie = (Array.isArray(raw) ? raw : [raw ?? '']).find((c) => c.includes('bcq_player=')) ?? '';
    expect(cookie).toMatch(/Max-Age=86400\b/);
    const token = /bcq_player=([^;]+)/.exec(cookie)?.[1] ?? '';
    const body = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as { iat: number; exp: number };
    expect(body.exp - body.iat).toBe(86400);
  });

  it('a player token older than 24 hours is refused, even one issued with the old 30-day expiry', () => {
    const secret = config().JWT_SECRET;
    const nowSec = Math.floor(Date.now() / 1000);
    const old = jwt.sign({ sub: '1', iat: nowSec - 25 * 3600 }, secret, { audience: 'player', expiresIn: 30 * 24 * 3600, algorithm: 'HS256' });
    const fresh = jwt.sign({ sub: '1', iat: nowSec - 23 * 3600 }, secret, { audience: 'player', expiresIn: 30 * 24 * 3600, algorithm: 'HS256' });
    expect(verify(old, 'player')).toBeNull();
    expect(verify<PlayerClaims>(fresh, 'player')?.sub).toBe(1);
  });

  it('phone with 3 players → choose → select-player', async () => {
    const phone = newPhone();
    const ids = [await insertUser(phone, 'พ่อ'), await insertUser(phone, 'ลูกคนโต', 'under15'), await insertUser(phone, 'ลูกคนเล็ก', 'under15')];
    const other = await insertUser(newPhone(), 'คนอื่น');
    const agent = request.agent(app);
    const r = await otpVerify(agent, phone, 'login');
    expect(r.body.kind).toBe('choose');
    expect(r.body.can_add).toBe(true);
    expect(r.body.players.map((p: any) => p.id)).toEqual(ids);
    expect(r.body.players[1]).toEqual({ id: ids[1], nickname: 'ลูกคนโต', age_group: 'under15', run_today: null, cards: 0 });
    // no session yet
    await agent.get('/api/me').expect(401);
    // cannot pick a player of another phone
    const bad = await agent.post('/api/auth/select-player').send({ player_id: other }).expect(404);
    expect(bad.body.error.code).toBe('PLAYER_NOT_FOUND');
    const s = await agent.post('/api/auth/select-player').send({ player_id: ids[2] }).expect(200);
    expect(s.body.player.id).toBe(ids[2]);
    expect((await agent.get('/api/me').expect(200)).body.nickname).toBe('ลูกคนเล็ก');
  });

  it('select-player without the OTP step → 401 NO_PENDING', async () => {
    const r = await request(app).post('/api/auth/select-player').send({ player_id: 1 }).expect(401);
    expect(r.body.error.code).toBe('NO_PENDING');
  });

  it('choose: can_add false when the phone is full', async () => {
    const phone = newPhone();
    for (let i = 0; i < 5; i++) await insertUser(phone, `คน${i}`);
    const r = await otpVerify(request.agent(app), phone, 'login');
    expect(r.body.kind).toBe('choose');
    expect(r.body.can_add).toBe(false);
  });
});

describe('register → POST /users', () => {
  it('register intent on a new phone → new (existing 0)', async () => {
    const v = await otpVerify(request.agent(app), newPhone(), 'register');
    expect(v.body).toEqual({ kind: 'new', existing: 0 });
  });

  it('register intent on a phone with a player → choose (the old account offered, not signed in) → create a second player', async () => {
    const phone = newPhone();
    const old = await insertUser(phone, 'แม่');
    const agent = request.agent(app);
    const v = await otpVerify(agent, phone, 'register');
    expect(v.body.kind).toBe('choose');
    expect(v.body.can_add).toBe(true);
    expect(v.body.players.map((p: { id: number }) => p.id)).toEqual([old]);
    await agent.get('/api/me').expect(401);
    const r = await agent
      .post('/api/users')
      .send({ nickname: '  น้อง   ฝ้าย ', age_group: 'under15', guardian_consent: true, consent: true, locale: 'en' })
      .expect(201);
    expect(r.body.player).toMatchObject({ nickname: 'น้อง ฝ้าย', age_group: 'under15', locale: 'en', gp_balance: 0 });
    const row = await one<any>(getPool(), 'SELECT phone, guardian_consent_at, consent_at, phone_verified_at FROM users WHERE id = ?', [r.body.player.id]);
    expect(row.phone).toBe(phone);
    expect(row.guardian_consent_at).not.toBeNull();
    expect(row.consent_at).not.toBeNull();
    expect(row.phone_verified_at).not.toBeNull();
    // signed in as the new player
    expect((await agent.get('/api/me').expect(200)).body.id).toBe(r.body.player.id);
  });

  it('under15 without guardian consent → 400 GUARDIAN_CONSENT_REQUIRED', async () => {
    const agent = request.agent(app);
    await otpVerify(agent, newPhone(), 'register');
    const r = await agent.post('/api/users').send({ nickname: 'เด็กดี', age_group: 'under15', guardian_consent: false, consent: true }).expect(400);
    expect(r.body.error.code).toBe('GUARDIAN_CONSENT_REQUIRED');
  });

  it('terms consent must be true', async () => {
    const agent = request.agent(app);
    await otpVerify(agent, newPhone(), 'register');
    const r = await agent.post('/api/users').send({ nickname: 'ใบไม้', age_group: 'adult', guardian_consent: false, consent: false }).expect(400);
    expect(r.body.error.code).toBe('VALIDATION');
  });

  it('rude nickname → 400 NICKNAME_NOT_ALLOWED', async () => {
    const agent = request.agent(app);
    await otpVerify(agent, newPhone(), 'register');
    for (const nickname of ['f.u.c.k', 'ไอ้สัตว์', '']) {
      const r = await agent.post('/api/users').send({ nickname, age_group: 'adult', guardian_consent: false, consent: true }).expect(400);
      expect(r.body.error.code).toBe('NICKNAME_NOT_ALLOWED');
    }
  });

  it('POST /users without OTP → 401 NO_PENDING', async () => {
    const r = await request(app).post('/api/users').send({ nickname: 'ใบไม้', age_group: 'adult', guardian_consent: false, consent: true }).expect(401);
    expect(r.body.error.code).toBe('NO_PENDING');
  });

  it('register intent on a phone with a player → choose → select the old account signs in as it', async () => {
    const phone = newPhone();
    const old = await insertUser(phone, 'แม่');
    const agent = request.agent(app);
    await otpVerify(agent, phone, 'register');
    await agent.post('/api/auth/select-player').send({ player_id: old }).expect(200);
    expect((await agent.get('/api/me').expect(200)).body.id).toBe(old);
  });

  it('max_players_per_phone: register intent on a full phone → choose with can_add false, POST /users → 409', async () => {
    const phone = newPhone();
    for (let i = 0; i < 4; i++) await insertUser(phone, `คน${i}`);
    const agent = request.agent(app);
    const v = await otpVerify(agent, phone, 'register');
    expect(v.body.kind).toBe('choose');
    expect(v.body.can_add).toBe(true);
    await agent.post('/api/users').send({ nickname: 'คนที่ห้า', age_group: 'adult', guardian_consent: false, consent: true }).expect(201);
    // the pending cookie is still valid, but the phone is now full
    const r = await agent.post('/api/users').send({ nickname: 'คนที่หก', age_group: 'adult', guardian_consent: false, consent: true }).expect(409);
    expect(r.body.error.code).toBe('PHONE_PLAYER_LIMIT');
    const again = await otpVerify(request.agent(app), phone, 'register');
    expect(again.status).toBe(200);
    expect(again.body.kind).toBe('choose');
    expect(again.body.can_add).toBe(false);
    expect(again.body.players).toHaveLength(5);
  });

  it('logout clears both cookies', async () => {
    const { agent } = await signUp(app);
    await agent.get('/api/me').expect(200);
    const r = await agent.post('/api/auth/logout').expect(200);
    expect(r.body).toEqual({ ok: true });
    await agent.get('/api/me').expect(401);
    await agent.post('/api/users').send({ nickname: 'อีกคน', age_group: 'adult', guardian_consent: false, consent: true }).expect(401);
  });
});

describe('sign-in hand-off to the home-screen app (iOS keeps its cookies apart from Safari)', () => {
  it('a signed-in player gets a code; the manifest carries it; a fresh browser redeems it for the same player', async () => {
    const { agent, me } = await signUp(app);
    await request(app).post('/api/auth/handoff').expect(401);
    const h = (await agent.post('/api/auth/handoff').send({}).expect(200)).body;
    expect(h.expires_in).toBe(2 * 3600);
    expect(h.manifest_url).toBe(`/api/auth/handoff/manifest.webmanifest?code=${encodeURIComponent(h.code)}`);

    const m = await request(app).get(h.manifest_url).expect(200);
    expect(m.headers['content-type']).toMatch(/application\/manifest\+json/);
    const manifest = JSON.parse(m.text);
    expect(manifest).toMatchObject({ name: 'Botanic Card Quest', scope: '/', display: 'standalone', start_url: `/?handoff=${encodeURIComponent(h.code)}` });
    // a bad code gives the plain manifest
    expect(JSON.parse((await request(app).get('/api/auth/handoff/manifest.webmanifest?code=nope').expect(200)).text).start_url).toBe('/');

    const app2 = request.agent(app); // the home-screen app: no cookies
    await app2.get('/api/me').expect(401);
    const r = await app2.post('/api/auth/handoff/redeem').send({ code: h.code }).expect(200);
    expect(r.body.player.id).toBe(me.id);
    expect((await app2.get('/api/me').expect(200)).body.id).toBe(me.id);

    const r2 = await request(app).post('/api/auth/handoff/redeem').send({ code: h.code }).expect(400);
    expect(r2.body.error.code).toBe('HANDOFF_INVALID');
  });

  it('a wrong code, or a player session token used as a code, is refused', async () => {
    const { me } = await signUp(app);
    expect((await request(app).post('/api/auth/handoff/redeem').send({ code: 'x'.repeat(40) }).expect(400)).body.error.code).toBe('HANDOFF_INVALID');
    const session = sign({ aud: 'player', sub: me.id });
    expect((await request(app).post('/api/auth/handoff/redeem').send({ code: session }).expect(400)).body.error.code).toBe('HANDOFF_INVALID');
  });
});

describe('switch between the players of one phone', () => {
  it('lists the players of the signed-in phone and switches without a new OTP', async () => {
    const { agent, phone, me } = await signUp(app);
    const kid = await insertUser(phone, 'น้องฝ้าย', 'under15');
    await insertUser(newPhone(), 'คนอื่น');
    const list = (await agent.get('/api/auth/players').expect(200)).body;
    expect(list.current).toBe(me.id);
    expect(list.players.map((p: { id: number }) => p.id)).toEqual([me.id, kid]);
    const r = await agent.post('/api/auth/switch').send({ player_id: kid }).expect(200);
    expect(r.body.player.id).toBe(kid);
    expect((await agent.get('/api/me').expect(200)).body.id).toBe(kid);
  });

  it('refuses a player of another phone, and needs a session', async () => {
    const { agent } = await signUp(app);
    const other = await insertUser(newPhone(), 'คนอื่น');
    expect((await agent.post('/api/auth/switch').send({ player_id: other }).expect(404)).body.error.code).toBe('PLAYER_NOT_FOUND');
    await request(app).get('/api/auth/players').expect(401);
    await request(app).post('/api/auth/switch').send({ player_id: other }).expect(401);
  });
});

describe('move to another device with a QR code', () => {
  it('a code signs a fresh device in as the same player, once', async () => {
    const { agent, me } = await signUp(app);
    await request(app).post('/api/auth/transfer').expect(401);
    const t = (await agent.post('/api/auth/transfer').send({}).expect(200)).body;
    expect(t.expires_in).toBe(300);
    const device = request.agent(app);
    const r = await device.post('/api/auth/transfer/redeem').send({ code: t.code }).expect(200);
    expect(r.body.player.id).toBe(me.id);
    expect((await device.get('/api/me').expect(200)).body.id).toBe(me.id);
    const again = await request(app).post('/api/auth/transfer/redeem').send({ code: t.code }).expect(400);
    expect(again.body.error.code).toBe('TRANSFER_INVALID');
  });

  it('a hand-off code or a session token is not a transfer code', async () => {
    const { agent, me } = await signUp(app);
    const h = (await agent.post('/api/auth/handoff').send({}).expect(200)).body;
    expect((await request(app).post('/api/auth/transfer/redeem').send({ code: h.code }).expect(400)).body.error.code).toBe('TRANSFER_INVALID');
    const session = sign({ aud: 'player', sub: me.id });
    expect((await request(app).post('/api/auth/transfer/redeem').send({ code: session }).expect(400)).body.error.code).toBe('TRANSFER_INVALID');
  });

  it('claimTransfer: one use per code, forgets codes that ran out', () => {
    expect(claimTransfer('a', 2_000, 1_000)).toBe(true);
    expect(claimTransfer('a', 2_000, 1_500)).toBe(false);
    expect(claimTransfer('b', 3_000, 2_500)).toBe(true);
    expect(claimTransfer('a', 4_000, 2_500)).toBe(true);
  });
});
