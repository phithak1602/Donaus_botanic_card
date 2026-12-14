// Phase 1 · runs: current run + expiry at park close (job function and lazy expiry).
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { closePool, getPool, one } from '../src/db';
import { now } from '../src/lib/time';
import { expireRuns } from '../src/modules/runs/service';
import { expireRunsJob } from '../src/modules/runs';
import { listJobs } from '../src/jobs';
import { buy, resetClock, resetPlayerData, setBangkokTime, signUp, webhook } from './helpers';

const app = createApp();

beforeAll(resetPlayerData);
beforeEach(() => setBangkokTime('10:00'));
afterEach(resetClock);
afterAll(() => closePool());

async function paidSolo() {
  const p = await signUp(app);
  const o = (await buy(p.agent, {})).body.order;
  await webhook(app, o.order_code, 'paid').expect(200);
  const runId = (await p.agent.get(`/api/orders/${o.id}`)).body.run_id as number;
  return { ...p, runId };
}
const statusOf = async (id: number) => (await one<{ status: string }>(getPool(), 'SELECT status FROM runs WHERE id = ?', [id]))?.status;

describe('GET /me/run/current', () => {
  it('no run → null with GP balance; needs a session', async () => {
    const { agent } = await signUp(app);
    expect((await agent.get('/api/me/run/current').expect(200)).body).toEqual({ run: null, gp_balance: 0 });
    await request(app).get('/api/me/run/current').expect(401);
  });

  it('a completed run is still current until park close', async () => {
    const { agent, runId } = await paidSolo();
    await getPool().query("UPDATE runs SET status = 'completed' WHERE id = ?", [runId]);
    expect((await agent.get('/api/me/run/current')).body.run).toMatchObject({ id: runId, status: 'completed' });
  });

  it('after park close the run is expired lazily, and a new purchase is possible the next day', async () => {
    const { agent, runId } = await paidSolo();
    setBangkokTime('16:30');
    expect((await agent.get('/api/me/run/current').expect(200)).body.run).toBeNull();
    expect(await statusOf(runId)).toBe('expired');
    setBangkokTime('09:00', '2027-01-16');
    expect((await buy(agent, {})).status).toBe(201);
  });
});

describe('expireRuns (park-close job)', () => {
  it('expires only active/completed runs past valid_until', async () => {
    await resetPlayerData();
    const a = await paidSolo();
    const b = await paidSolo();
    await getPool().query("UPDATE runs SET status = 'completed' WHERE id = ?", [b.runId]);
    const c = await paidSolo();
    await getPool().query("UPDATE runs SET status = 'refunded' WHERE id = ?", [c.runId]);

    expect(await expireRuns(getPool(), now())).toBe(0);
    setBangkokTime('16:29');
    expect(await expireRunsJob()).toBe(0);
    setBangkokTime('16:30');
    expect(await expireRunsJob()).toBe(2);
    expect(await statusOf(a.runId)).toBe('expired');
    expect(await statusOf(b.runId)).toBe('expired');
    expect(await statusOf(c.runId)).toBe('refunded');
    expect(await expireRunsJob()).toBe(0);
  });

  it('is registered as a cron job', () => {
    expect(listJobs().some((j) => j.name === 'expire-runs')).toBe(true);
  });
});
