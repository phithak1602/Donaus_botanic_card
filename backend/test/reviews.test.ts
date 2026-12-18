import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { closePool, getPool, one, q } from '../src/db';
import { cleanComment, maskPhones } from '../src/modules/reviews/service';
import { insertPlay, ledgerSum, paidSolo, resetClock, resetPlayerData, setBangkokTime } from './helpers';

const app = createApp();

beforeAll(resetPlayerData);
beforeEach(() => setBangkokTime('10:00'));
afterEach(resetClock);
afterAll(() => closePool());

async function finishedRun(status: 'completed' | 'expired' = 'completed') {
  const p = await paidSolo(app);
  await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 1 });
  await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 5 });
  await getPool().query(
    `UPDATE runs SET status = ?, completed_at = ${status === 'completed' ? 'CURRENT_TIMESTAMP(3)' : 'NULL'} WHERE id = ?`,
    [status, p.runId],
  );
  return p;
}

const body = { stars: 5, fav_station_id: 5, comment: 'สนุกมาก' };

describe('maskPhones', () => {
  it('hides all but the last four digits of phone-like numbers', () => {
    expect(maskPhones('โทร 0812345678 นะ')).toBe('โทร xxx-xxx-5678 นะ');
    expect(maskPhones('081-234-5678')).toBe('xxx-xxx-5678');
    expect(maskPhones('02 123 4567')).toBe('xxx-xxx-4567');
  });

  it('keeps short numbers such as station numbers and times', () => {
    expect(maskPhones('สถานี 6 กับ 7 ตอน 12:30 รอ 15 นาที')).toBe('สถานี 6 กับ 7 ตอน 12:30 รอ 15 นาที');
  });
});

describe('cleanComment', () => {
  it('never grows past 500 characters after masking a phone number', () => {
    const out = cleanComment(`${'ก'.repeat(490)}0812345678`) ?? '';
    expect(Array.from(out)).toHaveLength(500);
    expect(out).not.toMatch(/0812/);
  });

  it('counts emoji as one character each, as the database column does', () => {
    const out = cleanComment(`${'🌿'.repeat(245)}0812345678`) ?? '';
    expect(Array.from(out)).toHaveLength(257);
    expect(Array.from(cleanComment(`${'🌿'.repeat(495)}0812345678`) ?? '')).toHaveLength(500);
  });
});

describe('GET /me/runs/:id/review', () => {
  it('lists the stations the run played and the GP on offer', async () => {
    const p = await finishedRun();
    const r = await p.agent.get(`/api/me/runs/${p.runId}/review`).expect(200);
    expect(r.body).toEqual({
      can_review: true,
      reviewed: false,
      gp: 20,
      stations: [
        { id: 1, game: expect.any(String) },
        { id: 5, game: expect.any(String) },
      ],
    });
  });

  it('a run still going cannot be reviewed yet', async () => {
    const p = await paidSolo(app);
    const r = await p.agent.get(`/api/me/runs/${p.runId}/review`).expect(200);
    expect(r.body).toMatchObject({ can_review: false, reviewed: false });
  });
});

describe('POST /me/runs/:id/review', () => {
  it('stores the review and pays 20 GP once', async () => {
    const p = await finishedRun();
    const before = await ledgerSum(p.me.id);
    const r = await p.agent.post(`/api/me/runs/${p.runId}/review`).send(body).expect(200);
    expect(r.body).toEqual({ gp_added: 20, balance: before + 20 });
    const rows = await q<{ reason: string; delta: number; ref_type: string; ref_id: number }>(
      getPool(),
      "SELECT reason, delta, ref_type, ref_id FROM gp_ledger WHERE user_id = ? AND reason = 'review'",
      [p.me.id],
    );
    expect(rows).toEqual([{ reason: 'review', delta: 20, ref_type: 'run', ref_id: p.runId }]);
    const again = await p.agent.post(`/api/me/runs/${p.runId}/review`).send(body).expect(409);
    expect(again.body.error.code).toBe('ALREADY_REVIEWED');
    expect(await ledgerSum(p.me.id)).toBe(before + 20);
    expect((await p.agent.get(`/api/me/runs/${p.runId}/review`)).body).toMatchObject({
      can_review: false,
      reviewed: true,
    });
  });

  it('two presses at the same time still give one review and one GP row', async () => {
    const p = await finishedRun();
    const [a, b] = await Promise.all([
      p.agent.post(`/api/me/runs/${p.runId}/review`).send(body),
      p.agent.post(`/api/me/runs/${p.runId}/review`).send(body),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const n = await one<{ n: number }>(
      getPool(),
      "SELECT COUNT(*) AS n FROM gp_ledger WHERE user_id = ? AND reason = 'review'",
      [p.me.id],
    );
    expect(Number(n?.n)).toBe(1);
  });

  it('an expired run can be reviewed too', async () => {
    const p = await finishedRun('expired');
    await p.agent
      .post(`/api/me/runs/${p.runId}/review`)
      .send({ stars: 3, fav_station_id: null, comment: null })
      .expect(200);
  });

  it('a run still going is refused', async () => {
    const p = await paidSolo(app);
    const r = await p.agent.post(`/api/me/runs/${p.runId}/review`).send(body).expect(409);
    expect(r.body.error.code).toBe('RUN_NOT_ENDED');
  });

  it("another player's run is not found and pays nothing", async () => {
    const owner = await finishedRun();
    const other = await paidSolo(app);
    const r = await other.agent.post(`/api/me/runs/${owner.runId}/review`).send(body).expect(404);
    expect(r.body.error.code).toBe('RUN_NOT_FOUND');
    expect(await ledgerSum(other.me.id)).toBe(0);
  });

  it('a refunded run is not found', async () => {
    const p = await finishedRun();
    await getPool().query("UPDATE runs SET status = 'refunded' WHERE id = ?", [p.runId]);
    await p.agent.post(`/api/me/runs/${p.runId}/review`).send(body).expect(404);
  });

  it('rejects stars outside 1 to 5 and a favourite station the run did not play', async () => {
    const p = await finishedRun();
    await p.agent
      .post(`/api/me/runs/${p.runId}/review`)
      .send({ ...body, stars: 0 })
      .expect(400);
    await p.agent
      .post(`/api/me/runs/${p.runId}/review`)
      .send({ ...body, stars: 6 })
      .expect(400);
    await p.agent
      .post(`/api/me/runs/${p.runId}/review`)
      .send({ ...body, fav_station_id: 9 })
      .expect(400);
    await p.agent
      .post(`/api/me/runs/${p.runId}/review`)
      .send({ ...body, comment: 'ก'.repeat(501) })
      .expect(400);
  });

  it('stores a comment with a phone number masked and trims an empty one to null', async () => {
    const p = await finishedRun();
    await p.agent
      .post(`/api/me/runs/${p.runId}/review`)
      .send({ ...body, comment: '  ติดต่อ 0812345678 ได้  ' })
      .expect(200);
    const row = await one<{ comment: string }>(getPool(), 'SELECT comment FROM run_reviews WHERE run_id = ?', [
      p.runId,
    ]);
    expect(row?.comment).toBe('ติดต่อ xxx-xxx-5678 ได้');
    const q2 = await finishedRun();
    await q2.agent
      .post(`/api/me/runs/${q2.runId}/review`)
      .send({ ...body, comment: '   ' })
      .expect(200);
    const row2 = await one<{ comment: string | null }>(getPool(), 'SELECT comment FROM run_reviews WHERE run_id = ?', [
      q2.runId,
    ]);
    expect(row2?.comment).toBeNull();
  });

  it('accepts a 500-character comment that grows when its phone number is masked', async () => {
    const p = await finishedRun();
    await p.agent
      .post(`/api/me/runs/${p.runId}/review`)
      .send({ ...body, comment: `${'ก'.repeat(490)}0812345678` })
      .expect(200);
    const row = await one<{ comment: string }>(getPool(), 'SELECT comment FROM run_reviews WHERE run_id = ?', [
      p.runId,
    ]);
    expect(Array.from(row?.comment ?? '')).toHaveLength(500);
    expect(row?.comment).not.toMatch(/0812/);
  });

  it('a run already paid for is not paid again after its review row was swept', async () => {
    const p = await finishedRun();
    await p.agent.post(`/api/me/runs/${p.runId}/review`).send(body).expect(200);
    const paid = await ledgerSum(p.me.id);
    await getPool().query('DELETE FROM run_reviews WHERE run_id = ?', [p.runId]);
    expect((await p.agent.get(`/api/me/runs/${p.runId}/review`)).body).toMatchObject({
      can_review: false,
      reviewed: true,
    });
    const again = await p.agent.post(`/api/me/runs/${p.runId}/review`).send(body).expect(409);
    expect(again.body.error.code).toBe('ALREADY_REVIEWED');
    expect(await ledgerSum(p.me.id)).toBe(paid);
  });

  it('a run that played no station cannot be reviewed and pays nothing', async () => {
    const p = await paidSolo(app);
    await getPool().query("UPDATE runs SET status = 'expired' WHERE id = ?", [p.runId]);
    const before = await ledgerSum(p.me.id);
    expect((await p.agent.get(`/api/me/runs/${p.runId}/review`)).body).toMatchObject({ can_review: false });
    const r = await p.agent
      .post(`/api/me/runs/${p.runId}/review`)
      .send({ stars: 4, fav_station_id: null, comment: null })
      .expect(409);
    expect(r.body.error.code).toBe('RUN_NOT_PLAYED');
    expect(await ledgerSum(p.me.id)).toBe(before);
  });
});

describe('DELETE /me', () => {
  it('removes the reviews of the deleted player', async () => {
    const p = await finishedRun();
    await p.agent.post(`/api/me/runs/${p.runId}/review`).send(body).expect(200);
    await p.agent.delete('/api/me').expect(200);
    const n = await one<{ n: number }>(getPool(), 'SELECT COUNT(*) AS n FROM run_reviews WHERE user_id = ?', [p.me.id]);
    expect(Number(n?.n)).toBe(0);
  });
});
