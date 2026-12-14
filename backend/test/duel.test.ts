// Phase 5 · duels (04 §9, 03 §6, 07 "ดวล"): deck REST, Socket.IO /duel (rooms, queue, bots, turns, timeouts,
// sudden death, disconnects, stickers), GP via gp_ledger with the 30/day cap, history.
// Run with its own DB: TEST_DB_NAME=botanic_card_quest_test_c npx vitest run test/duel.test.ts
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as ioClient, type Socket } from 'socket.io-client';
import { DUEL_C2S, DUEL_NAMESPACE, DUEL_S2C, DEFAULT_SETTINGS } from '@bcq/shared';
import { createApp } from '../src/app';
import { config } from '../src/config';
import { closePool, getPool, q } from '../src/db';
import { COOKIE, sign } from '../src/lib/auth';
import { attachRealtime } from '../src/realtime';
import { reloadSettings } from '../src/settings';
import { setDuelTimingForTests } from '../src/modules/duel/config';
import { resetDuelHub } from '../src/modules/duel/hub';
import { ledgerSum, resetClock, signUp, type Agent } from './helpers';

const app = createApp();
const S = DEFAULT_SETTINGS;
const TIMING = { pickMs: 400, revealMs: 10, resultMs: 10, graceMs: 250, queueWaitMs: 300, roomTtlMs: 5000, botThinkMs: [0, 5] as [number, number], stickerCooldownMs: 60 };

const PLAYER_TABLES = ['match_turns', 'matches', 'decks', 'redemptions', 'gp_ledger', 'sign_scans', 'quiz_answers', 'user_cards', 'plays', 'checkins', 'group_members', 'runs', 'player_groups', 'order_refunds', 'payment_events', 'orders', 'name_reports', 'leaderboard_entries', 'otp_codes', 'users'];
async function resetDb() {
  if (!config().DB_NAME.includes('_test')) throw new Error('refusing to truncate a non-test database');
  const conn = await getPool().getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of PLAYER_TABLES) await conn.query(`TRUNCATE TABLE ${t}`).catch(() => undefined);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
}

let tplByElement: Record<string, number[]> = {};
let heritageTpl = 0;
async function loadTemplates() {
  const rows = await q<any>(getPool(), "SELECT t.id, t.kind, p.element FROM card_templates t JOIN plants p ON p.id = t.plant_id WHERE t.season_id = 1 ORDER BY t.id");
  tplByElement = { forest: [], water: [], dry: [] };
  for (const r of rows) {
    if ((r.kind === 'hero' || r.kind === 'explorer') && r.element) tplByElement[r.element].push(Number(r.id));
    if (r.kind === 'heritage' && !heritageTpl) heritageTpl = Number(r.id);
  }
}

let serialSeq = 0;
async function giveCard(userId: number, templateId: number, atk: number | null, tier = 'rare') {
  serialSeq += 1;
  const [r] = await getPool().query<any>(
    `INSERT INTO user_cards (user_id, template_id, season_id, best_step, atk, tier, serial, earned_at)
     VALUES (?, ?, 1, 5, ?, ?, ?, UTC_TIMESTAMP(3))`,
    [userId, templateId, atk, atk == null ? 'heritage' : tier, `TDUEL-${serialSeq}`],
  );
  return Number(r.insertId);
}

/** 4 cards of one element at `atk` (+ a seedling slot) saved as the deck. */
async function elementDeck(agent: Agent, userId: number, element: 'forest' | 'water', atk: number) {
  const ids: number[] = [];
  for (const t of tplByElement[element].slice(0, 4)) ids.push(await giveCard(userId, t, atk));
  await agent.put('/api/me/deck').send({ card_ids: [...ids, null] }).expect(200);
  return ids;
}

// ── socket client with an event log (events may arrive before the test waits for them) ────────

class Client {
  readonly log: { ev: string; data: any; at: number; taken?: boolean }[] = [];
  constructor(readonly s: Socket) {
    s.onAny((ev, data) => this.log.push({ ev, data, at: Date.now() }));
  }
  async ack<T = any>(ev: string, payload?: unknown): Promise<T> {
    return (await this.s.timeout(4000).emitWithAck(ev, payload ?? {})) as T;
  }
  async wait<T = any>(ev: string, pred: (d: any) => boolean = () => true, ms = 6000): Promise<T> {
    const end = Date.now() + ms;
    for (;;) {
      const hit = this.log.find((e) => !e.taken && e.ev === ev && pred(e.data));
      if (hit) {
        hit.taken = true;
        return hit.data as T;
      }
      if (Date.now() > end) throw new Error(`timeout waiting for ${ev}; got ${this.log.map((e) => e.ev).join(',')}`);
      await new Promise((r) => setTimeout(r, 5));
    }
  }
  all(ev: string) {
    return this.log.filter((e) => e.ev === ev).map((e) => e.data);
  }
  /** pick the lowest pickable slot on every turn:start (optionally only for some turns) */
  autoPick(only: (no: number) => boolean = () => true) {
    this.s.on(DUEL_S2C.turnStart, (d: any) => {
      if (only(d.no)) void this.ack(DUEL_C2S.pick, { match_id: d.match_id, slot: d.pickable[0] });
    });
  }
  close() {
    this.s.close();
  }
}

let server: HttpServer;
let url = '';
const clients: Client[] = [];
async function connect(userId: number): Promise<Client> {
  const s = ioClient(`${url}${DUEL_NAMESPACE}`, {
    path: '/socket.io',
    transports: ['websocket'],
    extraHeaders: { cookie: `${COOKIE.player}=${sign({ aud: 'player', sub: userId })}` },
    reconnection: false,
  });
  const c = new Client(s);
  clients.push(c);
  await new Promise<void>((res, rej) => {
    s.on('connect', () => res());
    s.on('connect_error', rej);
  });
  return c;
}

async function player(nickname?: string) {
  const p = await signUp(app, { nickname });
  return { ...p, id: p.me.id };
}

/** A creates a room, B joins: both get match:start. */
async function roomMatch(a: Client, b: Client) {
  const room = await a.ack(DUEL_C2S.roomCreate);
  expect(room.ok).toBe(true);
  const joined = await b.ack(DUEL_C2S.roomJoin, { room_code: room.room_code });
  expect(joined).toMatchObject({ ok: true, match_id: expect.any(Number) });
  const sa = await a.wait(DUEL_S2C.start);
  const sb = await b.wait(DUEL_S2C.start);
  return { matchId: joined.match_id as number, sa, sb, room };
}

beforeAll(async () => {
  resetClock();
  await reloadSettings();
  await loadTemplates();
  server = createServer(app);
  attachRealtime(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

beforeEach(async () => {
  setDuelTimingForTests(TIMING);
  resetDuelHub();
  await resetDb();
});

afterEach(() => {
  for (const c of clients.splice(0)) c.close();
  resetDuelHub();
});

afterAll(async () => {
  setDuelTimingForTests(null);
  await new Promise<void>((r) => server.close(() => r()));
  await closePool();
});

describe('deck REST (04 §9.1, §9.8)', () => {
  it('default deck = seedlings for a new player; save, validate, reload', async () => {
    const p = await player();
    const empty = await p.agent.get('/api/me/deck').expect(200);
    expect(empty.body).toMatchObject({ saved: false, card_ids: [null, null, null, null, null], total_atk: 5 * S.duel.borrowed_atk, pool: [] });
    expect(empty.body.deck[0]).toMatchObject({ slot: 0, seedling: true, atk: S.duel.borrowed_atk, element: null });
    expect(empty.body.rules).toMatchObject({ turns: S.duel.turns, pick_seconds: TIMING.pickMs / 1000, beats: { forest: 'water', water: 'dry', dry: 'forest' }, duel_daily_cap: 30 });

    const f = await giveCard(p.id, tplByElement.forest[0], 1500);
    const w = await giveCard(p.id, tplByElement.water[0], 900);
    const her = await giveCard(p.id, heritageTpl, null);
    const def = await p.agent.get('/api/me/deck').expect(200);
    expect(def.body.card_ids).toEqual([f, w, null, null, null]); // strongest first
    expect(def.body.pool.map((c: any) => c.card_id)).toEqual([f, w]); // heritage is not duelable

    const put = await p.agent.put('/api/me/deck').send({ card_ids: [w, null, f] }).expect(200);
    expect(put.body).toMatchObject({ saved: true, card_ids: [w, null, f, null, null], total_atk: 900 + 1500 + 3 * S.duel.borrowed_atk });
    expect(put.body.elements).toEqual({ forest: 1, water: 1, dry: 0, none: 3 });
    expect(put.body.deck[0].name.th).toBeTruthy();

    const other = await player();
    const theirs = await giveCard(other.id, tplByElement.dry[0], 800);
    const bad = async (ids: unknown[], code: string) => {
      const r = await p.agent.put('/api/me/deck').send({ card_ids: ids });
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe(code);
    };
    await bad([f, f], 'DECK_DUPLICATE');
    await bad([theirs], 'DECK_CARD_NOT_OWNED');
    await bad([her], 'DECK_CARD_NOT_DUELABLE');
    await bad([f, w, null, null, null, null], 'DECK_SIZE');
    await bad(['x'], 'VALIDATION');
    await request(app).get('/api/me/deck').expect(401);
  });
});

describe('socket /duel', () => {
  it('refuses a socket without a session', async () => {
    const anon = ioClient(`${url}${DUEL_NAMESPACE}`, { path: '/socket.io', transports: ['websocket'], reconnection: false });
    const msg = await new Promise<string>((res) => anon.on('connect_error', (e) => res(e.message)));
    anon.close();
    expect(msg).toBe('NO_SESSION');
  });

  it('friend room: habitat bonus decides turns, winner gets +10 GP in the ledger, stickers relay', async () => {
    setDuelTimingForTests({ ...TIMING, pickMs: 3000 });
    const A = await player('ใบไม้');
    const B = await player('ภูผา');
    await elementDeck(A.agent, A.id, 'forest', 1000);
    await elementDeck(B.agent, B.id, 'water', 1150);
    const a = await connect(A.id);
    const b = await connect(B.id);
    expect((await a.wait(DUEL_S2C.status)).active).toBeNull();

    const { matchId, sa, sb, room } = await roomMatch(a, b);
    expect(room.room_code).toMatch(/^\d{4}$/);
    expect(room.qr_text).toContain(`/duel/room?code=${room.room_code}`);
    expect(sa).toMatchObject({ match_id: matchId, mode: 'friend', gp_eligible: true, opponent: { nickname: 'ภูผา', is_bot: false } });
    expect(sb.opponent.nickname).toBe('ใบไม้');
    expect(sa.hand).toHaveLength(5);
    expect(sa.opponent.deck_atk).toBe(4 * 1150 + S.duel.borrowed_atk);

    // stickers: relay to the opponent, unknown id and spam refused
    expect(await a.ack(DUEL_C2S.sticker, { sticker_id: 3 })).toEqual({ ok: true });
    expect(await b.wait(DUEL_S2C.sticker)).toEqual({ match_id: matchId, sticker_id: 3, from: 'opponent' });
    expect(await a.ack(DUEL_C2S.sticker, { sticker_id: 3 })).toMatchObject({ ok: false, error: 'STICKER_COOLDOWN' });
    expect(await a.ack(DUEL_C2S.sticker, { sticker_id: 99 })).toMatchObject({ ok: false, error: 'BAD_STICKER' });

    // turn 1 by hand: A picks first → B hears "opponent picked"
    const t1 = await a.wait(DUEL_S2C.turnStart);
    expect(t1).toMatchObject({ no: 1, sudden_death: false, pickable: [0, 1, 2, 3, 4] });
    expect(await a.ack(DUEL_C2S.pick, { match_id: matchId, slot: 0 })).toEqual({ ok: true, no: 1, slot: 0 });
    expect(await a.ack(DUEL_C2S.pick, { match_id: matchId, slot: 1 })).toMatchObject({ ok: false, error: 'ALREADY_PICKED' });
    await b.wait(DUEL_S2C.opponentPicked, (d) => d.no === 1);
    expect(await b.ack(DUEL_C2S.pick, { match_id: matchId, card_id: sb.hand[0].card_id })).toEqual({ ok: true, no: 1, slot: 0 });
    const locked = await a.wait(DUEL_S2C.locked);
    expect(locked).toMatchObject({ no: 1, you_random: false, opponent_random: false });
    const r1 = await a.wait(DUEL_S2C.reveal);
    const bonusAtk = Math.floor((1000 * (100 + S.duel.bonus_pct)) / 100);
    expect(r1).toMatchObject({ no: 1, result: 'win', score: { you: 1, opponent: 0 }, you: { atk_final: bonusAtk, bonus: true }, opponent: { atk_final: 1150, bonus: false } });
    expect(r1.hand[0].used).toBe(true);
    const rb1 = await b.wait(DUEL_S2C.reveal);
    expect(rb1).toMatchObject({ result: 'lose', score: { you: 0, opponent: 1 } });

    // a used card cannot be picked again
    await a.wait(DUEL_S2C.turnStart, (d) => d.no === 2);
    expect(await a.ack(DUEL_C2S.pick, { match_id: matchId, slot: 0 })).toMatchObject({ ok: false, error: 'CARD_USED' });
    expect(await a.ack(DUEL_C2S.pick, { match_id: matchId, slot: 1 })).toMatchObject({ ok: true });
    expect(await b.ack(DUEL_C2S.pick, { match_id: matchId, slot: 1 })).toMatchObject({ ok: true });
    a.autoPick((no) => no >= 3);
    b.autoPick((no) => no >= 3);

    const endA = await a.wait(DUEL_S2C.end);
    const endB = await b.wait(DUEL_S2C.end);
    expect(endA).toMatchObject({ match_id: matchId, result: 'win', reason: 'score', score: { you: 3, opponent: 0 }, gp_awarded: 10, gp_balance: 10, gp_today: { earned: 10, cap: 30, left: 20 }, daily_cap_left: 20, is_bot: false });
    expect(endB).toMatchObject({ result: 'lose', gp_awarded: 0, gp_balance: 0 });
    expect(Math.abs(Date.parse(endA.server_now) - Date.now())).toBeLessThan(5000);
    const [m] = await q<any>(getPool(), 'SELECT * FROM matches WHERE id = ?', [matchId]);
    expect(m).toMatchObject({ match_mode: 'friend', room_code: room.room_code, status: 'finished', winner_side: 'p1', winner_user_id: A.id, score: '3-0', gp_awarded: 10 });
    const turns = await q<any>(getPool(), 'SELECT * FROM match_turns WHERE match_id = ? ORDER BY turn_no', [matchId]);
    expect(turns.map((t) => t.result)).toEqual(['p1', 'p1', 'p1']);
    const ledger = await q<any>(getPool(), 'SELECT * FROM gp_ledger WHERE user_id = ?', [A.id]);
    expect(ledger).toHaveLength(1);
    expect(ledger[0]).toMatchObject({ delta: 10, reason: 'duel', ref_type: 'match', ref_id: matchId });
    expect(await ledgerSum(B.id)).toBe(0);
    expect((await a.wait(DUEL_S2C.status, (d) => d.active === null)).active).toBeNull();
  });

  it('daily cap: duel GP stops at 30 a Bangkok day', async () => {
    const A = await player();
    const B = await player();
    await elementDeck(A.agent, A.id, 'forest', 1000);
    await elementDeck(B.agent, B.id, 'water', 1150);
    await getPool().query("INSERT INTO gp_ledger (user_id, delta, reason, ref_type) VALUES (?, 25, 'duel', 'match')", [A.id]);
    const a = await connect(A.id);
    const b = await connect(B.id);
    a.autoPick();
    b.autoPick();
    await roomMatch(a, b);
    expect(await a.wait(DUEL_S2C.end)).toMatchObject({ result: 'win', gp_awarded: 5, gp_today: { earned: 30, left: 0 } });
    await roomMatch(a, b);
    expect(await a.wait(DUEL_S2C.end)).toMatchObject({ result: 'win', gp_awarded: 0, gp_today: { earned: 30, left: 0 } });
    expect(await ledgerSum(A.id)).toBe(30);
  });

  it('timeout: the server picks a random unused card for a silent player', async () => {
    const A = await player();
    const B = await player();
    await elementDeck(A.agent, A.id, 'forest', 1000);
    await elementDeck(B.agent, B.id, 'water', 1150);
    const a = await connect(A.id);
    const b = await connect(B.id);
    a.autoPick();
    const t0 = Date.now();
    const { matchId } = await roomMatch(a, b);
    const l1 = await a.wait(DUEL_S2C.locked);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(TIMING.pickMs - 50);
    expect(l1).toMatchObject({ you_random: false, opponent_random: true });
    const r1 = await b.wait(DUEL_S2C.reveal);
    expect(r1.you.random).toBe(true);
    const end = await a.wait(DUEL_S2C.end);
    expect(end.result).toBe('win');
    const turns = await q<any>(getPool(), 'SELECT p2_random, p2_card FROM match_turns WHERE match_id = ?', [matchId]);
    expect(turns.every((t) => t.p2_random === 1)).toBe(true);
    expect(new Set(turns.map((t) => t.p2_card)).size).toBe(turns.length); // never the same card twice
  });

  it('bot: all-seedling decks draw every turn → sudden death (any card) → draw after the limit, no GP', async () => {
    const A = await player();
    const a = await connect(A.id);
    a.autoPick();
    const r = await a.ack(DUEL_C2S.bot, { level: 'easy' });
    expect(r).toMatchObject({ ok: true, match_id: expect.any(Number) });
    const st = await a.wait(DUEL_S2C.start);
    expect(st).toMatchObject({ mode: 'bot', bot_level: 'easy', gp_eligible: false, opponent: { is_bot: true, nickname: 'น้องชมพูนัชร์', mascot: 'chompu', deck_atk: 5 * S.duel.borrowed_atk } });
    const sd = await a.wait(DUEL_S2C.suddenDeath);
    expect(sd).toMatchObject({ round: 1, score: { you: 0, opponent: 0 } });
    const t6 = await a.wait(DUEL_S2C.turnStart, (d) => d.no === S.duel.turns + 1);
    expect(t6).toMatchObject({ sudden_death: true, pickable: [0, 1, 2, 3, 4] }); // every card again
    const end = await a.wait(DUEL_S2C.end);
    expect(end).toMatchObject({ result: 'draw', reason: 'sudden_death_limit', sudden_death: true, gp_awarded: 0, is_bot: true });
    const reveals = a.all(DUEL_S2C.reveal);
    expect(reveals.every((x) => x.result === 'draw')).toBe(true);
    const [m] = await q<any>(getPool(), 'SELECT status, winner_side, p2_user_id, bot_level FROM matches WHERE id = ?', [r.match_id]);
    expect(m).toEqual({ status: 'finished', winner_side: 'none', p2_user_id: null, bot_level: 'easy' });
    const n = await q<any>(getPool(), 'SELECT COUNT(*) AS n FROM match_turns WHERE match_id = ?', [r.match_id]);
    expect(Number(n[0].n)).toBeGreaterThan(S.duel.turns);
  });

  it('bot: leaving the practice calls it off (abandoned, no winner), not in the stats or the history list', async () => {
    const A = await player();
    const a = await connect(A.id);
    const r = await a.ack(DUEL_C2S.bot, { level: 'easy' });
    await a.wait(DUEL_S2C.turnStart);
    expect(await a.ack(DUEL_C2S.leave)).toMatchObject({ ok: true, match_id: r.match_id });
    expect(await a.wait(DUEL_S2C.end)).toMatchObject({ reason: 'abandoned', is_bot: true, gp_awarded: 0 });
    const [m] = await q<any>(getPool(), 'SELECT status, winner_side FROM matches WHERE id = ?', [r.match_id]);
    expect(m.status).toBe('abandoned');
    expect(m.winner_side).toBeNull();
    const h = (await A.agent.get('/api/me/duels').expect(200)).body;
    expect(h.stats).toMatchObject({ played: 0, losses: 0 });
    expect(h.recent.some((x: any) => x.match_id === r.match_id || x.id === r.match_id)).toBe(false);
    // free for the next match at once
    expect(await a.ack(DUEL_C2S.bot, { level: 'easy' })).toMatchObject({ ok: true });
  });

  it('bot: mirrors the player deck (ATK × level %) and never pays GP', async () => {
    const A = await player();
    for (const t of [...tplByElement.forest.slice(0, 3), ...tplByElement.water.slice(0, 2)]) await giveCard(A.id, t, 2000, 'epic');
    const a = await connect(A.id);
    a.autoPick();
    const r = await a.ack(DUEL_C2S.bot, { level: 'hard' });
    const st = await a.wait(DUEL_S2C.start);
    const [row] = await q<any>(getPool(), "SELECT setting_value FROM settings WHERE setting_key = 'duel_live'");
    const pct = (typeof row.setting_value === 'string' ? JSON.parse(row.setting_value) : row.setting_value).bot_atk_pct.hard;
    expect(st.opponent).toMatchObject({ bot_level: 'hard', mascot: 'pruk', deck_atk: 5 * Math.floor((2000 * pct) / 100) });
    const end = await a.wait(DUEL_S2C.end);
    expect(end).toMatchObject({ match_id: r.match_id, gp_awarded: 0, is_bot: true });
    expect(await ledgerSum(A.id)).toBe(0);
  });

  it('random queue: two near decks are matched; a lonely player times out with a bot suggestion; cancel works', async () => {
    const A = await player();
    const B = await player();
    const C = await player();
    for (const t of tplByElement.forest.slice(0, 4)) await giveCard(C.id, t, 2500);
    const a = await connect(A.id);
    const b = await connect(B.id);
    const c = await connect(C.id);
    const qa = await a.ack(DUEL_C2S.queue);
    expect(qa).toMatchObject({ ok: true, deck_atk: 5 * S.duel.borrowed_atk, queued_at: qa.since });
    expect(Date.parse(qa.server_now)).toBeGreaterThanOrEqual(Date.parse(qa.queued_at));
    expect(Date.parse(qa.until) - Date.parse(qa.queued_at)).toBe(TIMING.queueWaitMs);
    expect((await a.wait(DUEL_S2C.status, (d) => d.active?.kind === 'queue')).active.kind).toBe('queue');
    expect(await c.ack(DUEL_C2S.queue)).toMatchObject({ ok: true }); // 10,300 ATK: outside ±15 % of 1,500
    expect(await b.ack(DUEL_C2S.queue)).toMatchObject({ ok: true });
    const sa = await a.wait(DUEL_S2C.start);
    const sb = await b.wait(DUEL_S2C.start);
    expect(sa.mode).toBe('random');
    expect(sa.match_id).toBe(sb.match_id);
    expect(await c.wait(DUEL_S2C.queueTimeout)).toMatchObject({ suggest_bot: 'medium' });
    expect(await c.ack(DUEL_C2S.status)).toEqual({ ok: true, active: null, server_now: expect.any(String) });
    // cancel
    expect(await c.ack(DUEL_C2S.queue)).toMatchObject({ ok: true });
    expect(await c.ack(DUEL_C2S.cancel)).toEqual({ ok: true });
    expect(await c.ack(DUEL_C2S.status)).toEqual({ ok: true, active: null, server_now: expect.any(String) });
  });

  it('one activity per player: no second match, own room, unknown code, every tab gets the events', async () => {
    setDuelTimingForTests({ ...TIMING, pickMs: 3000 });
    const A = await player();
    const B = await player();
    const a = await connect(A.id);
    const a2 = await connect(A.id);
    const b = await connect(B.id);
    const room = await a.ack(DUEL_C2S.roomCreate);
    expect(await a2.ack(DUEL_C2S.roomJoin, { room_code: room.room_code })).toMatchObject({ ok: false, error: 'ROOM_OWN' });
    expect(await b.ack(DUEL_C2S.roomJoin, { room_code: room.room_code === '9999' ? '9998' : '9999' })).toMatchObject({ ok: false, error: 'ROOM_NOT_FOUND' });
    expect(await b.ack(DUEL_C2S.roomJoin, { room_code: 'abc' })).toMatchObject({ ok: false, error: 'VALIDATION' });
    // a new room replaces the old one
    const room2 = await a.ack(DUEL_C2S.roomCreate);
    expect(await b.ack(DUEL_C2S.roomJoin, { room_code: room.room_code })).toMatchObject({ ok: false, error: 'ROOM_NOT_FOUND' });
    const j = await b.ack(DUEL_C2S.roomJoin, { room_code: room2.room_code });
    expect(j.ok).toBe(true);
    await a2.wait(DUEL_S2C.start); // second tab sees the match too
    await a2.wait(DUEL_S2C.turnStart);
    expect(await a.ack(DUEL_C2S.roomCreate)).toEqual({ ok: false, error: 'ALREADY_IN_MATCH', match_id: j.match_id });
    expect(await a.ack(DUEL_C2S.bot, { level: 'easy' })).toMatchObject({ ok: false, error: 'ALREADY_IN_MATCH' });
    expect(await b.ack(DUEL_C2S.queue)).toMatchObject({ ok: false, error: 'ALREADY_IN_MATCH' });
    const snap = await a2.ack(DUEL_C2S.state, { match_id: j.match_id });
    expect(snap).toMatchObject({ ok: true, match_id: j.match_id, phase: 'pick', turn: { no: 1, you_picked: null, opponent_picked: false }, opponent_connected: true });
    expect(await a2.ack(DUEL_C2S.state, { match_id: j.match_id + 1 })).toMatchObject({ ok: false, error: 'MATCH_NOT_ACTIVE' });
    // leaving gives the match to the opponent, but before any turn was played it pays no GP
    expect(await a.ack(DUEL_C2S.leave)).toMatchObject({ ok: true });
    expect(await b.wait(DUEL_S2C.end)).toMatchObject({ result: 'win', reason: 'forfeit', gp_awarded: 0 });
    expect(await a2.wait(DUEL_S2C.end)).toMatchObject({ result: 'lose', reason: 'forfeit' });
    expect(await ledgerSum(B.id)).toBe(0);
  });

  it('giving up after a played turn pays the winner', async () => {
    const A = await player();
    const B = await player();
    const a = await connect(A.id);
    const b = await connect(B.id);
    a.autoPick();
    b.autoPick();
    const { matchId } = await roomMatch(a, b);
    await a.wait(DUEL_S2C.reveal, (d) => d.no === 1);
    await a.wait(DUEL_S2C.turnStart, (d) => d.no === 2);
    expect(await a.ack(DUEL_C2S.leave)).toMatchObject({ ok: true, match_id: matchId });
    expect(await b.wait(DUEL_S2C.end)).toMatchObject({ result: 'win', reason: 'forfeit', gp_awarded: 10 });
    expect(await ledgerSum(B.id)).toBe(10);
  });

  it('a room whose owner closed the app cannot be joined until the owner is back', async () => {
    const A = await player();
    const B = await player();
    const a = await connect(A.id);
    const b = await connect(B.id);
    const room = await a.ack(DUEL_C2S.roomCreate);
    a.close();
    await new Promise((r) => setTimeout(r, 50));
    expect(await b.ack(DUEL_C2S.roomJoin, { room_code: room.room_code })).toEqual({ ok: false, error: 'ROOM_HOST_AWAY' });
    const a2 = await connect(A.id);
    expect((await a2.wait(DUEL_S2C.status)).active).toMatchObject({ kind: 'room', room_code: room.room_code });
    expect(await b.ack(DUEL_C2S.roomJoin, { room_code: room.room_code })).toMatchObject({ ok: true });
    await a2.wait(DUEL_S2C.start);
  });

  it('a player who stays away gets the full grace time on every turn', async () => {
    setDuelTimingForTests({ ...TIMING, pickMs: 200, graceMs: 500 });
    const A = await player();
    const B = await player();
    const a = await connect(A.id);
    const b = await connect(B.id);
    a.autoPick();
    await roomMatch(a, b);
    b.close();
    const end = await a.wait(DUEL_S2C.end, () => true, 10_000);
    expect(end).toMatchObject({ result: 'win', reason: 'disconnect', gp_awarded: 0 });
    const at = (ev: string, no: number) => a.log.find((e) => e.ev === ev && e.data.no === no)!.at;
    expect(at(DUEL_S2C.locked, 2) - at(DUEL_S2C.turnStart, 2)).toBeGreaterThanOrEqual(450);
  });

  it('disconnect: reconnect inside the grace keeps playing; staying away loses the turns, then the match', async () => {
    // all-seedling decks: every played turn is a draw, so only the missed turns decide
    const A = await player();
    const B = await player();
    const a = await connect(A.id);
    let b = await connect(B.id);
    a.autoPick();
    const { matchId } = await roomMatch(a, b);
    // B drops and comes back quickly
    b.close();
    expect(await a.wait(DUEL_S2C.opponentLeft)).toMatchObject({ match_id: matchId, grace_until: expect.any(String) });
    b = await connect(B.id);
    expect(await a.wait(DUEL_S2C.opponentBack)).toEqual({ match_id: matchId, grace_until: null });
    expect((await b.wait(DUEL_S2C.status)).active).toEqual({ kind: 'match', match_id: matchId });
    const snap = await b.ack(DUEL_C2S.state, { match_id: matchId });
    expect(snap).toMatchObject({ ok: true, opponent_connected: true });
    expect(snap.hand).toHaveLength(5);
    expect(await b.ack(DUEL_C2S.pick, { match_id: matchId, slot: 0 })).toMatchObject({ ok: true });
    await a.wait(DUEL_S2C.reveal, (d) => d.no === 1);
    // B leaves for good: misses turns after the grace, loses after missed_turns_to_lose
    b.close();
    const end = await a.wait(DUEL_S2C.end, () => true, 10_000);
    expect(end).toMatchObject({ result: 'win', reason: 'disconnect', gp_awarded: 10 });
    const forfeits = a.all(DUEL_S2C.reveal).filter((r) => r.opponent.forfeit);
    expect(forfeits.length).toBeGreaterThanOrEqual(1);
    expect(forfeits[0]).toMatchObject({ result: 'win', opponent: { card: null, atk_final: 0 } });
    const [m] = await q<any>(getPool(), 'SELECT status, winner_user_id FROM matches WHERE id = ?', [matchId]);
    expect(m).toEqual({ status: 'finished', winner_user_id: A.id });
  });

  it('both players gone → abandoned, nobody gets GP', async () => {
    const A = await player();
    const B = await player();
    const a = await connect(A.id);
    const b = await connect(B.id);
    const { matchId } = await roomMatch(a, b);
    a.close();
    b.close();
    for (let i = 0; i < 200; i += 1) {
      const [m] = await q<any>(getPool(), 'SELECT status FROM matches WHERE id = ?', [matchId]);
      if (m.status !== 'playing') break;
      await new Promise((r) => setTimeout(r, 20));
    }
    const [m] = await q<any>(getPool(), 'SELECT status, winner_side, gp_awarded FROM matches WHERE id = ?', [matchId]);
    expect(m).toEqual({ status: 'abandoned', winner_side: null, gp_awarded: 0 });
    expect(await ledgerSum(A.id)).toBe(0);
  });
});

describe('GET /me/duels (DuelHistory)', () => {
  it('stats, GP today, trophies, recent matches and one match in detail', async () => {
    const A = await player('ใบไม้');
    const B = await player('ภูผา');
    await elementDeck(A.agent, A.id, 'forest', 1000);
    await elementDeck(B.agent, B.id, 'water', 1150);
    const a = await connect(A.id);
    const b = await connect(B.id);
    a.autoPick();
    b.autoPick();
    const { matchId } = await roomMatch(a, b);
    await a.wait(DUEL_S2C.end);
    await roomMatch(a, b);
    await a.wait(DUEL_S2C.end);
    const bot = await a.ack(DUEL_C2S.bot, { level: 'medium' });
    await a.wait(DUEL_S2C.end, (d) => d.match_id === bot.match_id);

    const h = await A.agent.get('/api/me/duels').expect(200);
    expect(h.body.stats.played).toBe(3);
    expect(h.body.stats.wins).toBeGreaterThanOrEqual(2);
    expect(h.body.gp_today).toEqual({ earned: 20, cap: 30, left: 10 });
    expect(h.body.trophies.map((t: any) => [t.id, t.earned])).toEqual([
      ['first_win', true],
      ['beat_hard_bot', false],
      ['win_streak_3', h.body.stats.wins === 3],
    ]);
    expect(h.body.recent).toHaveLength(3);
    expect(h.body.recent[0]).toMatchObject({ match_id: bot.match_id, mode: 'bot', bot_level: 'medium', opponent: { is_bot: true, nickname: 'น้องแคทลียา' }, gp_awarded: 0 });
    expect(h.body.recent[2]).toMatchObject({ match_id: matchId, mode: 'friend', result: 'win', score: '3-0', end_reason: 'score', gp_awarded: 10, opponent: { nickname: 'ภูผา', is_bot: false } });
    expect(h.body.active).toBeNull();

    const hb = await B.agent.get('/api/me/duels?limit=1').expect(200);
    expect(hb.body.recent).toHaveLength(1);
    expect(hb.body.stats).toMatchObject({ played: 2, wins: 0, losses: 2 });
    expect(hb.body.recent[0]).toMatchObject({ result: 'lose', score: '0-3', gp_awarded: 0, opponent: { nickname: 'ใบไม้' } });

    const d = await B.agent.get(`/api/me/duels/${matchId}`).expect(200);
    expect(d.body).toMatchObject({ match_id: matchId, status: 'finished', result: 'lose' });
    expect(d.body.turns).toHaveLength(3);
    expect(d.body.turns[0]).toMatchObject({ no: 1, result: 'lose', you: { atk_final: 1150, bonus: false }, opponent: { bonus: true } });
    expect(d.body.turns[0].you.card.element).toBe('water');
    const other = await player();
    await other.agent.get(`/api/me/duels/${matchId}`).expect(404);
  });
});
