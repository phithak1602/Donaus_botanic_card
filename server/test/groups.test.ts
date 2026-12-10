// Phase 1 · groups: join code lookup, joining (seats, expiry, one group per phone per day), host view.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { closePool, getPool, q } from '../src/db';
import { buy, buyGroup, newPhone, parkCloseIso, resetClock, resetPlayerData, setBangkokTime, signUp, webhook } from './helpers';

const app = createApp();

beforeAll(resetPlayerData);
beforeEach(() => setBangkokTime('10:00'));
afterEach(resetClock);
afterAll(() => closePool());

const join = (agent: any, groupId: number, code: string) => agent.post(`/api/groups/${groupId}/join`).send({ code });

describe('team of 4', () => {
  it('host + 3 members join; the 5th person gets GROUP_FULL; host view shows everyone', async () => {
    const host = await signUp(app, { nickname: 'หัวหน้า' });
    const order = await buyGroup(app, host.agent, 'team', 4, 'ทีมผีเสื้อ');
    const { id, join_code } = order.group;

    const info = await request(app).get(`/api/groups/by-code/${join_code}`).expect(200);
    expect(info.body).toEqual({
      id,
      kind: 'team',
      name: 'ทีมผีเสื้อ',
      mode: 'medium',
      seats: 4,
      seats_used: 1,
      host_nickname: 'หัวหน้า',
      expires_at: parkCloseIso(),
    });

    const members = [];
    for (let i = 0; i < 3; i++) {
      const m = await signUp(app, { nickname: `สมาชิก${i + 1}` });
      const r = await join(m.agent, id, join_code.toLowerCase()).expect(200);
      expect(r.body.group_id).toBe(id);
      const run = (await m.agent.get('/api/me/run/current').expect(200)).body.run;
      expect(run).toMatchObject({ id: r.body.run_id, group_id: id, mode: 'medium', status: 'active', valid_until: parkCloseIso() });
      members.push(m);
    }
    // joining again is idempotent
    const again = await join(members[0].agent, id, join_code).expect(200);
    expect(again.body.group_id).toBe(id);

    const late = await signUp(app);
    const full = await join(late.agent, id, join_code).expect(409);
    expect(full.body.error.code).toBe('GROUP_FULL');
    const byCode = await request(app).get(`/api/groups/by-code/${join_code}`).expect(404);
    expect(byCode.body.error).toMatchObject({ code: 'GROUP_CODE_INVALID', details: { reason: 'full' } });

    // member runs belong to the host's order
    const runs = await q<any>(getPool(), 'SELECT order_id FROM runs WHERE group_id = ?', [id]);
    expect(runs).toHaveLength(4);
    expect(new Set(runs.map((r) => r.order_id))).toEqual(new Set([order.id]));

    await getPool().query('UPDATE runs SET run_score = 1000 WHERE id = ?', [order.run_id]);
    await getPool().query('UPDATE runs SET run_score = 2000 WHERE group_id = ? AND id <> ?', [id, order.run_id]);
    const view = await host.agent.get(`/api/groups/${id}`).expect(200);
    expect(view.body).toMatchObject({ id, kind: 'team', name: 'ทีมผีเสื้อ', join_code, seats: 4, seats_used: 4, is_host: true, average: 1750 });
    expect(view.body.members).toHaveLength(4);
    expect(view.body.members[0]).toMatchObject({ nickname: 'หัวหน้า', is_host: true, plays: true, stations_done: 0, run_score: 1000 });

    // a host who does not play is left out of the average
    await getPool().query('UPDATE group_members SET plays = 0 WHERE group_id = ? AND is_host = 1', [id]);
    const member = await members[1].agent.get(`/api/groups/${id}`).expect(200);
    expect(member.body).toMatchObject({ average: 2000, is_host: false });

    // outsiders cannot see the group
    expect((await late.agent.get(`/api/groups/${id}`).expect(404)).body.error.code).toBe('GROUP_NOT_FOUND');
  });

  it('stations_done counts distinct stations played in the run', async () => {
    const host = await signUp(app);
    const order = await buyGroup(app, host.agent, 'team', 2);
    const ins = `INSERT INTO plays (user_id, run_id, station_id, game_type, play_mode, play_date, attempt_no, raw_score, step, atk, tier, duration_ms)
                 VALUES (?, ?, ?, 'pitcher', 'medium', '2027-01-15', 1, 10, 5, 750, 'common', 60000)`;
    for (const st of [1, 1, 2]) await getPool().query(ins, [host.me.id, order.run_id, st]);
    const v = await host.agent.get(`/api/groups/${order.group.id}`).expect(200);
    expect(v.body.members[0].stations_done).toBe(2);
    expect((await host.agent.get('/api/me/run/current')).body.run.stations_done).toBe(2);
  });
});

describe('join rules', () => {
  it('unknown / malformed code → GROUP_CODE_INVALID not_found; wrong code for the id → not_found', async () => {
    for (const c of ['ZZZZZZ', 'abc', '!!!!!!']) {
      const r = await request(app).get(`/api/groups/by-code/${c}`).expect(404);
      expect(r.body.error).toMatchObject({ code: 'GROUP_CODE_INVALID', details: { reason: 'not_found' } });
    }
    const host = await signUp(app);
    const order = await buyGroup(app, host.agent, 'team', 3);
    const m = await signUp(app);
    const r = await join(m.agent, order.group.id, 'ZZZZZZ').expect(404);
    expect(r.body.error.details.reason).toBe('not_found');
  });

  it('expired code after park close → GROUP_CODE_INVALID expired', async () => {
    const host = await signUp(app);
    const order = await buyGroup(app, host.agent, 'team', 3);
    const m = await signUp(app);
    setBangkokTime('16:31');
    const a = await request(app).get(`/api/groups/by-code/${order.group.join_code}`).expect(404);
    expect(a.body.error.details.reason).toBe('expired');
    const b = await join(m.agent, order.group.id, order.group.join_code).expect(404);
    expect(b.body.error).toMatchObject({ code: 'GROUP_CODE_INVALID', details: { reason: 'expired' } });
  });

  it('same phone: may join the same group, but not a different group the same day', async () => {
    const phone = newPhone();
    const parent = await signUp(app, { phone, nickname: 'แม่' });
    const child = await signUp(app, { phone, nickname: 'ลูก', age_group: 'under15' });
    const child2 = await signUp(app, { phone, nickname: 'ลูกเล็ก', age_group: 'under15' });
    const g1 = await buyGroup(app, (await signUp(app)).agent, 'team', 6, 'ทีมหนึ่ง');
    const g2 = await buyGroup(app, (await signUp(app)).agent, 'team', 6, 'ทีมสอง');
    await join(parent.agent, g1.group.id, g1.group.join_code).expect(200);
    await join(child.agent, g1.group.id, g1.group.join_code).expect(200);
    const r = await join(child2.agent, g2.group.id, g2.group.join_code).expect(409);
    expect(r.body.error.code).toBe('GROUP_OTHER_TODAY');
    // the next Bangkok day the phone is free again (old runs have expired by then)
    setBangkokTime('09:00', '2027-01-16');
    const g3 = await buyGroup(app, (await signUp(app)).agent, 'team', 6, 'ทีมสาม');
    await join(child2.agent, g3.group.id, g3.group.join_code).expect(200);
  });

  it('a host phone counts too: another player on the host phone cannot join a second group', async () => {
    const phone = newPhone();
    const host = await signUp(app, { phone });
    await buyGroup(app, host.agent, 'team', 3, 'ทีมบ้าน');
    const sibling = await signUp(app, { phone });
    const other = await buyGroup(app, (await signUp(app)).agent, 'team', 3, 'ทีมอื่น');
    expect((await join(sibling.agent, other.group.id, other.group.join_code).expect(409)).body.error.code).toBe('GROUP_OTHER_TODAY');
  });

  it('a player with a solo run today cannot join → RUN_ALREADY_ACTIVE', async () => {
    const solo = await signUp(app);
    const o = (await buy(solo.agent, {})).body.order;
    await webhook(app, o.order_code, 'paid').expect(200);
    const g = await buyGroup(app, (await signUp(app)).agent, 'team', 3);
    expect((await join(solo.agent, g.group.id, g.group.join_code).expect(409)).body.error.code).toBe('RUN_ALREADY_ACTIVE');
  });

  it('two players racing for the last seat: exactly one gets it', async () => {
    const g = await buyGroup(app, (await signUp(app)).agent, 'team', 2);
    const a = await signUp(app);
    const b = await signUp(app);
    const [ra, rb] = await Promise.all([join(a.agent, g.group.id, g.group.join_code), join(b.agent, g.group.id, g.group.join_code)]);
    expect([ra.status, rb.status].sort()).toEqual([200, 409]);
    const n = await q(getPool(), 'SELECT user_id FROM group_members WHERE group_id = ?', [g.group.id]);
    expect(n).toHaveLength(2);
  });

  it('join needs a session', async () => {
    await request(app).post('/api/groups/1/join').send({ code: 'ABCDEF' }).expect(401);
  });
});
