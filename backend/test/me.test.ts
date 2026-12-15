// Player's own area: GET /me/runs (scoping, buyer vs joiner), GET /me/stats, receipt PDF only for the player's own
// paid order (404 otherwise), GET /legal/:doc (3 languages, version, placeholder) and PATCH /me prefs validation.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { config } from '../src/config';
import { closePool, getPool } from '../src/db';
import { buy, buyGroup, insertPlay, paidSolo, resetClock, setBangkokTime, signUp, webhook } from './helpers';

const app = createApp();
const db = () => getPool();

/** Like helpers.resetPlayerData, also for per-agent test DBs (botanic_card_quest_test_b …). */
const PLAYER_TABLES = [
  'match_turns',
  'matches',
  'decks',
  'redemptions',
  'gp_ledger',
  'sign_scans',
  'quiz_answers',
  'user_cards',
  'plays',
  'checkins',
  'group_members',
  'runs',
  'player_groups',
  'order_refunds',
  'payment_events',
  'orders',
  'name_reports',
  'leaderboard_entries',
  'otp_codes',
  'users',
];
async function resetPlayerData() {
  if (!/_test(_[a-z0-9]+)?$/.test(config().DB_NAME)) throw new Error('refusing to truncate a non-test database');
  const conn = await db().getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of PLAYER_TABLES) await conn.query(`TRUNCATE TABLE ${t}`);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
}

/** supertest: collect a binary body */
const binary = (res: any, cb: (e: Error | null, b: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => cb(null, Buffer.concat(chunks)));
};

beforeAll(resetPlayerData);
beforeEach(() => setBangkokTime('10:00'));
afterEach(resetClock);
afterAll(() => closePool());

describe('GET /me/runs', () => {
  it('lists only my runs; the buyer sees the order and receipt, a joiner does not', async () => {
    const host = await signUp(app);
    const g = await buyGroup(app, host.agent, 'team', 3, 'ทีมใบเตย');
    const joiner = await signUp(app);
    await joiner.agent.post(`/api/groups/${g.group.id}/join`).send({ code: g.group.join_code }).expect(200);
    const other = await paidSolo(app);

    const mine = (await host.agent.get('/api/me/runs').expect(200)).body.items;
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      id: g.run_id,
      kind: 'team',
      mode: 'medium',
      status: 'active',
      group_name: 'ทีมใบเตย',
      is_buyer: true,
      order_status: 'paid',
      stations_done: 0,
      stations_total: 10,
      receipt_path: `/me/runs/${g.run_id}/receipt.pdf`,
    });
    expect(mine[0].order_code).toMatch(/\S+/);
    expect(mine[0].amount_paid).toBeGreaterThan(0);

    const joined = (await joiner.agent.get('/api/me/runs').expect(200)).body.items;
    expect(joined).toHaveLength(1);
    expect(joined[0]).toMatchObject({
      kind: 'team',
      group_name: 'ทีมใบเตย',
      is_buyer: false,
      order_code: null,
      amount_paid: null,
      order_status: null,
      receipt_path: null,
    });

    const theirs = (await other.agent.get('/api/me/runs').expect(200)).body.items;
    expect(theirs.map((r: { id: number }) => r.id)).toEqual([other.runId]);
    expect(theirs[0]).toMatchObject({ kind: 'solo', group_name: null, is_buyer: true });

    await request(app).get('/api/me/runs').expect(401);
  });

  it('counts passed stations and lists newest first; an unpaid order has no receipt', async () => {
    const p = await paidSolo(app);
    await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 1 });
    await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 2 });
    await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 2 });
    await insertPlay({ userId: p.me.id, runId: p.runId, stationId: 3, reviewStatus: 'voided' });
    await db().query("UPDATE runs SET status = 'expired' WHERE id = ?", [p.runId]);
    setBangkokTime('10:00', '2027-01-16');
    const o = (await buy(p.agent, { mode: 'hard' })).body.order; // still pending
    const items = (await p.agent.get('/api/me/runs').expect(200)).body.items;
    expect(items).toHaveLength(1); // a pending order has no run yet
    expect(items[0]).toMatchObject({ id: p.runId, stations_done: 2, status: 'expired' });
    await webhook(app, o.order_code, 'paid').expect(200);
    const after = (await p.agent.get('/api/me/runs').expect(200)).body.items;
    expect(after.map((r: { mode: string }) => r.mode)).toEqual(['hard', 'medium']);
    // the school invoice case: run exists but no money taken yet
    await db().query("UPDATE orders SET status = 'invoiced', paid_at = NULL WHERE id = ?", [o.id]);
    const inv = (await p.agent.get('/api/me/runs').expect(200)).body.items[0];
    expect(inv).toMatchObject({ is_buyer: true, amount_paid: null, receipt_path: null, order_status: 'invoiced' });
  });
});

describe('GET /me/runs/:id/receipt.pdf', () => {
  it('returns a PDF for my own paid order only', async () => {
    const p = await paidSolo(app);
    const r = await p.agent.get(`/api/me/runs/${p.runId}/receipt.pdf`).buffer(true).parse(binary).expect(200);
    expect(r.headers['content-type']).toBe('application/pdf');
    expect(r.headers['content-disposition']).toMatch(/^attachment; filename="receipt-[A-Za-z0-9-]+\.pdf"$/);
    const pdf = r.body as Buffer;
    expect(pdf.subarray(0, 8).toString('latin1')).toBe('%PDF-1.7');
    expect(pdf.subarray(-6).toString('latin1')).toBe('%%EOF\n');
    const text = pdf.toString('latin1');
    expect(text).toContain('/FontFile2');
    expect(text).toContain('/ToUnicode');
    // xref offsets point at the objects
    const start = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe('xref');

    // somebody else's run, a joiner's run, an unknown run → 404
    const other = await paidSolo(app);
    expect((await other.agent.get(`/api/me/runs/${p.runId}/receipt.pdf`).expect(404)).body.error.code).toBe(
      'RECEIPT_NOT_FOUND',
    );
    const host = await signUp(app);
    const g = await buyGroup(app, host.agent, 'school', 10, 'โรงเรียนบ้านสวน');
    const joiner = await signUp(app);
    const j = (await joiner.agent.post(`/api/groups/${g.group.id}/join`).send({ code: g.group.join_code }).expect(200))
      .body;
    expect((await joiner.agent.get(`/api/me/runs/${j.run_id}/receipt.pdf`).expect(404)).body.error.code).toBe(
      'RECEIPT_NOT_FOUND',
    );
    await host.agent.get(`/api/me/runs/${g.run_id}/receipt.pdf`).buffer(true).parse(binary).expect(200);
    await p.agent.get('/api/me/runs/99999999/receipt.pdf').expect(404);
    await request(app).get(`/api/me/runs/${p.runId}/receipt.pdf`).expect(401);
  });

  it('no receipt while unpaid; a refunded order still has its receipt', async () => {
    const p = await paidSolo(app);
    await db().query(
      "UPDATE orders o JOIN runs r ON r.order_id = o.id SET o.status = 'invoiced', o.paid_at = NULL WHERE r.id = ?",
      [p.runId],
    );
    await p.agent.get(`/api/me/runs/${p.runId}/receipt.pdf`).expect(404);
    await db().query(
      "UPDATE orders o JOIN runs r ON r.order_id = o.id SET o.status = 'refunded', o.paid_at = UTC_TIMESTAMP(3), o.refunded_amount = o.amount, o.refunded_at = UTC_TIMESTAMP(3) WHERE r.id = ?",
      [p.runId],
    );
    await p.agent.get(`/api/me/runs/${p.runId}/receipt.pdf`).buffer(true).parse(binary).expect(200);
  });
});

describe('GET /me/stats', () => {
  it('runs, best score, species, duels W/L/D, GP, group, season rank', async () => {
    await resetPlayerData();
    const a = await paidSolo(app);
    const b = await paidSolo(app);
    await db().query('UPDATE runs SET run_score = 13750 WHERE id = ?', [a.runId]);
    await db().query('UPDATE runs SET run_score = 19850 WHERE id = ?', [b.runId]);
    const ins = (p1: number, p2: number | null, side: 'p1' | 'p2' | 'none', status = 'finished') =>
      db().query(
        "INSERT INTO matches (match_mode, p1_user_id, p2_user_id, p1_deck, p2_deck, winner_user_id, winner_side, status) VALUES ('random', ?, ?, '[]', '[]', ?, ?, ?)",
        [p1, p2, side === 'p1' ? p1 : side === 'p2' ? p2 : null, side, status],
      );
    await ins(a.me.id, b.me.id, 'p1'); // a won
    await ins(b.me.id, a.me.id, 'p2'); // a won (as p2)
    await ins(b.me.id, a.me.id, 'p1'); // a lost
    await ins(a.me.id, null, 'p2'); // a lost to a bot
    await ins(a.me.id, b.me.id, 'none'); // draw
    await ins(a.me.id, b.me.id, 'p1', 'abandoned'); // not counted

    const s = (await a.agent.get('/api/me/stats').expect(200)).body;
    expect(s).toMatchObject({
      runs: 1,
      best_score: 13750,
      season_rank: 2,
      duels: { won: 2, lost: 2, draw: 1 },
      gp_balance: 0,
      group_name: null,
    });
    expect(s.cards.total).toBeGreaterThan(0);
    expect(s.cards.owned).toBe(0);
    expect((await b.agent.get('/api/me/stats').expect(200)).body).toMatchObject({
      season_rank: 1,
      duels: { won: 1, lost: 2, draw: 1 },
    });

    // a run with a play waiting for review is not ranked; a player with no score has no rank
    await insertPlay({ userId: b.me.id, runId: b.runId, stationId: 1, reviewStatus: 'pending' });
    expect((await a.agent.get('/api/me/stats').expect(200)).body.season_rank).toBe(1);
    const c = await signUp(app);
    expect((await c.agent.get('/api/me/stats').expect(200)).body).toMatchObject({
      runs: 0,
      best_score: 0,
      season_rank: null,
    });
    await request(app).get('/api/me/stats').expect(401);
  });

  it('season rank is taken on the board of the best run mode (owner 2026-12-15: boards are per mode)', async () => {
    await resetPlayerData();
    const easy = await paidSolo(app, { mode: 'easy' });
    const hard = await paidSolo(app, { mode: 'hard' });
    const hard2 = await paidSolo(app, { mode: 'hard' });
    await db().query('UPDATE runs SET run_score = 17000 WHERE id = ?', [easy.runId]);
    await db().query('UPDATE runs SET run_score = 25000 WHERE id = ?', [hard.runId]);
    await db().query('UPDATE runs SET run_score = 26000 WHERE id = ?', [hard2.runId]);
    expect((await easy.agent.get('/api/me/stats').expect(200)).body.season_rank).toBe(1);
    expect((await hard.agent.get('/api/me/stats').expect(200)).body.season_rank).toBe(2);
    expect((await hard2.agent.get('/api/me/stats').expect(200)).body.season_rank).toBe(1);
  });
});

describe('GET /legal/:doc', () => {
  it('serves terms and privacy in 3 languages with version and effective date (public)', async () => {
    const th = (await request(app).get('/api/legal/terms?lang=th').expect(200)).body;
    expect(th).toMatchObject({
      doc: 'terms',
      lang: 'th',
      version: expect.any(String),
      effective_date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    });
    expect(th.title).toBeTruthy();
    expect(th.body).toBeTruthy();
    const en = (await request(app).get('/api/legal/privacy').set('Accept-Language', 'en-US').expect(200)).body;
    expect(en).toMatchObject({ doc: 'privacy', lang: 'en' });
    const zh = (await request(app).get('/api/legal/privacy?lang=zh').expect(200)).body;
    expect(zh.lang).toBe('zh');
    expect(zh.title).not.toBe(en.title);
    expect(typeof th.placeholder).toBe('boolean');
    expect((await request(app).get('/api/legal/cookies').expect(404)).body.error.code).toBe('LEGAL_DOC_NOT_FOUND');
  });
});

describe('PATCH /me (Profile / Settings)', () => {
  it('validates prefs, merges them and keeps the nickname filter', async () => {
    const { agent } = await signUp(app);
    expect(
      (
        await agent
          .patch('/api/me')
          .send({ prefs: { text_size: 'huge' } })
          .expect(400)
      ).body.error.code,
    ).toBe('VALIDATION');
    expect(
      (
        await agent
          .patch('/api/me')
          .send({ prefs: { sound: 'yes' } })
          .expect(400)
      ).body.error.code,
    ).toBe('VALIDATION');
    expect(
      (
        await agent
          .patch('/api/me')
          .send({ prefs: { dark: true } })
          .expect(400)
      ).body.error.code,
    ).toBe('VALIDATION');
    expect((await agent.patch('/api/me').send({ locale: 'fr' }).expect(400)).body.error.code).toBe('VALIDATION');
    await agent
      .patch('/api/me')
      .send({ prefs: { text_size: 'large', sound: true } })
      .expect(200);
    const me = (
      await agent
        .patch('/api/me')
        .send({ prefs: { high_contrast: true }, locale: 'zh' })
        .expect(200)
    ).body;
    expect(me.prefs).toEqual({ text_size: 'large', sound: true, high_contrast: true });
    expect(me.locale).toBe('zh');
    expect((await agent.patch('/api/me').send({ nickname: 'shit happens' }).expect(400)).body.error.code).toBe(
      'NICKNAME_NOT_ALLOWED',
    );
    expect((await agent.patch('/api/me').send({ nickname: 'นักสำรวจใบไม้' }).expect(200)).body.nickname).toBe(
      'นักสำรวจใบไม้',
    );
  });
});
