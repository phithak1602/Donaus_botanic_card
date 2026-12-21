import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { closePool, exec, getPool, one, q } from '../src/db';
import { ipLock } from '../src/modules/auth/pin';
import { addMinutes, now } from '../src/lib/time';
import {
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

describe('the finance player search keeps its own path', () => {
  it('GET /admin/players?q= is the player search for all staff, not the PIN lookup', async () => {
    const { phone } = await signUp(app, { nickname: 'ค้นเจอ' });
    const staff = await staffAgent(app, 'test_desk7', 'staff');
    const admin = await staffAgent(app, 'test_boss2', 'admin');
    for (const agent of [staff, admin]) {
      const r = await agent.get('/api/admin/players').query({ q: phone }).expect(200);
      expect(r.body.rows).toEqual([expect.objectContaining({ nickname: 'ค้นเจอ', phone_masked: expect.any(String) })]);
      expect(JSON.stringify(r.body.rows)).not.toContain(phone);
    }
  });
});
