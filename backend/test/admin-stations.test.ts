// Phase 2 · staff session, AdminStations, AdminQRPrint, QR rotation (08, 07 admin, 04 §10).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { parseQr } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, getPool, json, q } from '../src/db';
import { listJobs } from '../src/jobs';
import { addDays, verifyQrSignature } from '../src/modules/checkins/qr';
import { rotateQrNow } from '../src/scripts/rotate-qr';
import {
  createStaff,
  paidSolo,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
  snapshotStations,
  staffAgent,
  stationQr,
  TEST_DAY,
} from './helpers';

const app = createApp();
let restoreStations: () => Promise<void>;

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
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

const auditRows = (action: string) =>
  q<{ actor_type: string; actor_id: number | null; target: string; payload: unknown }>(
    getPool(),
    'SELECT actor_type, actor_id, target, payload FROM audit_log WHERE action = ? ORDER BY id',
    [action],
  );
const secrets = async () =>
  new Map(
    (await q<{ id: number; qr_secret: string }>(getPool(), 'SELECT id, qr_secret FROM stations')).map((r) => [
      r.id,
      r.qr_secret,
    ]),
  );

describe('staff session', () => {
  it('login → StaffMe + bcq_staff cookie; /admin/me; logout; every step audited', async () => {
    const id = await createStaff('test_admin1', 'correct-horse-battery', 'admin');
    const agent = request.agent(app);
    const r = await agent
      .post('/api/admin/auth/login')
      .send({ username: 'test_admin1', password: 'correct-horse-battery' })
      .expect(200);
    expect(r.body).toEqual({ id, username: 'test_admin1', display_name: 'ทดสอบ test_admin1', role: 'admin' });
    expect(String(r.headers['set-cookie'])).toMatch(/bcq_staff=.*HttpOnly/i);
    expect((await agent.get('/api/admin/me').expect(200)).body).toMatchObject({ id, role: 'admin' });
    expect((await auditRows('staff_login')).at(-1)).toMatchObject({
      actor_type: 'staff',
      actor_id: id,
      target: 'staff:test_admin1',
    });
    const last = await q(getPool(), 'SELECT last_login_at FROM staff_users WHERE id = ?', [id]);
    expect(last[0].last_login_at).not.toBeNull();

    await agent.post('/api/admin/auth/logout').expect(200, { ok: true });
    expect((await agent.get('/api/admin/me').expect(401)).body.error.code).toBe('NO_SESSION');
    expect((await auditRows('staff_logout')).length).toBe(1);
  });

  it('wrong password / unknown login / disabled account → 401 LOGIN_FAILED (audited), no cookie', async () => {
    await createStaff('test_admin2', 'correct-horse-battery');
    await createStaff('test_gone', 'correct-horse-battery', 'staff', false);
    for (const [username, password] of [
      ['test_admin2', 'wrong-password'],
      ['test_nobody', 'whatever-password'],
      ['test_gone', 'correct-horse-battery'],
    ]) {
      const r = await request(app).post('/api/admin/auth/login').send({ username, password }).expect(401);
      expect(r.body.error.code).toBe('LOGIN_FAILED');
      expect(r.headers['set-cookie']).toBeUndefined();
    }
    const failed = await auditRows('staff_login_failed');
    expect(failed.map((f) => json<any>(f.payload, {}).reason)).toEqual(['password', 'unknown', 'inactive']);
    await request(app).post('/api/admin/auth/login').send({ username: '' }).expect(400);
  });

  it('no staff session → 401 on every admin route; a player cookie is not a staff session', async () => {
    const { agent: player } = await paidSolo(app);
    for (const a of [request(app), player]) {
      expect((await a.get('/api/admin/me').expect(401)).body.error.code).toBe('NO_SESSION');
      await a.get('/api/admin/stations').expect(401);
      await a.patch('/api/admin/stations/1').send({ active: false }).expect(401);
      await a.post('/api/admin/stations/1/qr/rotate').expect(401);
      await a.get('/api/admin/stations/qr-print').expect(401);
    }
  });

  it('an account disabled after login loses access at once', async () => {
    const agent = await staffAgent(app, 'test_soon_off', 'staff');
    await agent.get('/api/admin/stations').expect(200);
    await getPool().query("UPDATE staff_users SET active = 0 WHERE login = 'test_soon_off'");
    await agent.get('/api/admin/stations').expect(401);
  });
});

describe('admin stations', () => {
  it('GET → 10 rows with plant_change, check-ins today, allowed fallbacks', async () => {
    const admin = await staffAgent(app, 'test_list');
    const p = await paidSolo(app);
    await p.agent
      .post('/api/checkins')
      .send({ qr: await stationQr(2) })
      .expect(200);
    await p.agent
      .post('/api/checkins')
      .send({ qr: await stationQr(2) })
      .expect(200);
    const rows = (await admin.get('/api/admin/stations').expect(200)).body;
    expect(rows).toHaveLength(10);
    const r2 = rows.find((r: any) => r.id === 2);
    expect(r2).toMatchObject({
      id: 2,
      game: 'leafseeker',
      plant_change: 'fixed',
      checkins_today: 2,
      active_now: 1,
      fallback_options: ['fb_quiz', 'fb_spotdiff'],
    });
    expect(r2.updated_at).toMatch(/Z$/);
    expect(rows.find((r: any) => r.id === 1).checkins_today).toBe(0);
  });

  it('PATCH closes/reopens a station, sets coordinates and fallback; audit row with before/after; staff role allowed', async () => {
    const staff = await staffAgent(app, 'test_staff_patch', 'staff');
    const r = await staff
      .patch('/api/admin/stations/3')
      .send({ active: false, closed_reason: 'ซ่อมหลังคา', lat: 18.9, lng: 98.86, force_fallback: true })
      .expect(200);
    expect(r.body).toMatchObject({
      id: 3,
      active: false,
      closed_reason: 'ซ่อมหลังคา',
      lat: 18.9,
      lng: 98.86,
      force_fallback: true,
    });
    const pub = (await request(app).get('/api/stations')).body.find((s: any) => s.id === 3);
    expect(pub).toMatchObject({ active: false, closed_reason: 'ซ่อมหลังคา' });

    const a = (await auditRows('station_update')).at(-1)!;
    expect(a).toMatchObject({ actor_type: 'staff', target: 'station:3' });
    expect(json<any>(a.payload, {})).toEqual({
      before: { active: true, closed_reason: null, lat: 18.887255, lng: 98.861785, force_fallback: false },
      after: { active: false, closed_reason: 'ซ่อมหลังคา', lat: 18.9, lng: 98.86, force_fallback: true },
    });

    const reopen = await staff.patch('/api/admin/stations/3').send({ active: true }).expect(200);
    expect(reopen.body).toMatchObject({ active: true, closed_reason: null });
  });

  it('fallback_game moved to the game config page: 400 FALLBACK_MOVED; bad bodies → 400', async () => {
    const admin = await staffAgent(app, 'test_fb');
    const moved = await admin.patch('/api/admin/stations/10').send({ fallback_game: 'fb_lotusload' }).expect(400);
    expect(moved.body.error.code).toBe('FALLBACK_MOVED');
    await admin.patch('/api/admin/stations/10').send({}).expect(400);
    await admin.patch('/api/admin/stations/10').send({ game_type: 'pipes' }).expect(400);
    await admin.patch('/api/admin/stations/10').send({ lat: 200 }).expect(400);
    expect((await admin.patch('/api/admin/stations/42').send({ active: false }).expect(404)).body.error.code).toBe(
      'STATION_NOT_FOUND',
    );
  });
});

describe('QR print + rotation', () => {
  it('qr-print: the fixed codes (verify against parse + signature), the same on any day', async () => {
    const admin = await staffAgent(app, 'test_print');
    const sec = await secrets();
    const rows = (await admin.get('/api/admin/stations/qr-print').expect(200)).body;
    expect(rows).toHaveLength(10);
    for (const r of rows) {
      expect(r.date).toBeUndefined();
      const p = parseQr(r.qr);
      expect(p).toMatchObject({ kind: 'station', stationId: r.station_id });
      expect(verifyQrSignature(sec.get(r.station_id)!, r.station_id, (p as any).sig)).toBe(true);
      expect(r.qr).toBe(await stationQr(r.station_id));
    }
    expect(rows[0].name).toEqual({ th: 'พืชกินแมลง', en: 'Carnivorous Plants', zh: '食虫植物' });

    // the next day the codes are the same
    setBangkokTime('09:00', addDays(TEST_DAY, 1));
    expect((await admin.get('/api/admin/stations/qr-print').expect(200)).body.map((r: any) => r.qr)).toEqual(
      rows.map((r: any) => r.qr),
    );
    // a printed code checks in
    const p = await paidSolo(app);
    await p.agent.post('/api/checkins').send({ qr: rows[4].qr }).expect(200);
    // viewing codes is not audited; printing is (POST …/printed from AdminQRPrint)
    expect((await auditRows('qr_print')).length).toBe(0);
    await admin.post('/api/admin/stations/qr-print/printed').send({}).expect(200, { ok: true });
    expect((await auditRows('qr_print')).map((r) => r.target)).toEqual(['stations']);
  });

  it('rotating a station changes its codes (old printed code → QR_INVALID), others stay; audited', async () => {
    const admin = await staffAgent(app, 'test_rotate');
    const before = (await admin.get('/api/admin/stations/qr-print').expect(200)).body;
    await admin.post('/api/admin/stations/2/qr/rotate').expect(200, { ok: true, rotated: 1 });
    const after = (await admin.get('/api/admin/stations/qr-print').expect(200)).body;
    expect(after[1].qr).not.toBe(before[1].qr);
    for (const i of [0, 2, 3, 4, 5, 6, 7, 8, 9]) expect(after[i].qr).toBe(before[i].qr);
    expect((await auditRows('qr_rotate')).at(-1)).toMatchObject({ actor_type: 'staff', target: 'station:2' });

    const p = await paidSolo(app);
    expect((await p.agent.post('/api/checkins').send({ qr: before[1].qr }).expect(400)).body.error.code).toBe(
      'QR_INVALID',
    );
    await p.agent.post('/api/checkins').send({ qr: after[1].qr }).expect(200);

    await admin.post('/api/admin/stations/qr/rotate').expect(200, { ok: true, rotated: 10 });
    const all = (await admin.get('/api/admin/stations/qr-print').expect(200)).body;
    for (let i = 0; i < 10; i++) expect(all[i].qr).not.toBe(after[i].qr);
    await admin.post('/api/admin/stations/77/qr/rotate').expect(404);
  });

  it('rotate-qr script changes every signature and writes a system audit row', async () => {
    const s0 = await secrets();
    expect(await rotateQrNow()).toBe(10);
    const s1 = await secrets();
    for (const [id, sec] of s0) expect(s1.get(id)).not.toBe(sec);
    expect((await auditRows('qr_rotate')).at(-1)).toMatchObject({ actor_type: 'system', target: 'stations:all' });
    expect(await rotateQrNow(4)).toBe(1);
  });
});

describe('jobs', () => {
  it('no daily QR job any more (the codes are fixed)', () => {
    expect(listJobs().some((j) => j.name === 'qr-day')).toBe(false);
  });
});
