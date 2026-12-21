// Shared helpers for API integration tests (test DB botanic_card_quest_test only).
import request from 'supertest';
import type { Express } from 'express';
import { expect } from 'vitest';
import { scorePlay, targetOfStation, withGameConfig, zonedTimeToUtc } from '@bcq/shared';
import type { Mode } from '@bcq/shared';
import { config } from '../src/config';
import { getPool } from '../src/db';
import { now as serverNow, setClockOffsetForTests } from '../src/lib/time';

/** Player-side tables; settings, seasons, stations, plants, card templates, rewards, shops stay. */
const PLAYER_TABLES = [
  'match_turns',
  'matches',
  'decks',
  'redemptions',
  'gp_ledger',
  'run_reviews',
  'sign_scans',
  'quiz_answers',
  'user_cards',
  'plays',
  'checkins',
  'group_members',
  'runs',
  'player_groups',
  'payment_events',
  'order_refunds',
  'orders',
  'name_reports',
  'leaderboard_entries',
  'otp_codes',
  'phone_pins',
  'users',
];

export async function resetPlayerData() {
  if (!/_test(_[a-z0-9]+)?$/.test(config().DB_NAME)) throw new Error('refusing to truncate a non-test database');
  const conn = await getPool().getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const t of PLAYER_TABLES) await conn.query(`TRUNCATE TABLE ${t}`);
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
}

/** Move the server clock (lib/time now()) to a Bangkok wall-clock time inside the seed season. */
export const TEST_DAY = '2027-01-15';
export function setBangkokTime(time = '10:00', date = TEST_DAY) {
  setClockOffsetForTests(zonedTimeToUtc(date, time, 'Asia/Bangkok').getTime() - Date.now());
}
export function resetClock() {
  setClockOffsetForTests(0);
}
/** Park close of TEST_DAY (settings park_hours.close = 16:30 Bangkok in the seed). */
export const parkCloseIso = (date = TEST_DAY, close = '16:30') =>
  zonedTimeToUtc(date, close, 'Asia/Bangkok').toISOString();

export type Agent = ReturnType<typeof request.agent>;

let phoneSeq = 0;
/** A fresh valid Thai mobile number per call. */
export function newPhone(): string {
  phoneSeq += 1;
  return `08${String(10_000_000 + (((Date.now() % 1_000_000) * 7 + phoneSeq * 7919) % 89_999_999)).padStart(8, '0')}`;
}

/** PIN every test player gets (not a weak PIN). */
export const TEST_PIN = '482913';

/** Sign in with phone + PIN (POST /auth/pin/verify). */
export async function pinVerify(
  agent: Agent,
  phone: string,
  pin: string = TEST_PIN,
  intent: 'login' | 'register' = 'login',
) {
  return agent.post('/api/auth/pin/verify').send({ phone, pin, intent });
}

/** Give a phone the test PIN directly (players inserted with insertUser have none). */
export async function setPhonePin(phone: string, pin: string = TEST_PIN) {
  const { setPinHash } = await import('../src/modules/auth/pin');
  await setPinHash(getPool(), phone, pin, serverNow());
}

/** Register a new player on a phone (PIN + POST /users). Returns the signed-in agent and Me. */
export async function signUp(
  app: Express,
  opts: { phone?: string; nickname?: string; age_group?: 'adult' | 'under15'; agent?: Agent } = {},
) {
  const agent = opts.agent ?? request.agent(app);
  const phone = opts.phone ?? newPhone();
  const v = await agent.post('/api/auth/pin/register').send({ phone, pin: TEST_PIN });
  expect(v.status).toBe(200);
  const r = await agent
    .post('/api/users')
    .send({
      nickname: opts.nickname ?? `ผู้เล่น${phoneSeq}`,
      age_group: opts.age_group ?? 'adult',
      guardian_consent: true,
      consent: true,
    })
    .expect(201);
  return { agent, phone, me: r.body.player as { id: number; nickname: string } };
}

/** Insert a player row directly (fast setup for phone-limit cases). */
export async function insertUser(phone: string, nickname: string, age: 'adult' | 'under15' = 'adult') {
  const [r] = await getPool().query<any>(
    "INSERT INTO users (nickname, phone, age_group, consent_at, locale) VALUES (?, ?, ?, UTC_TIMESTAMP(3), 'th')",
    [nickname, phone, age],
  );
  return Number(r.insertId);
}

/** Mock webhook (unsigned, test env). */
export function webhook(
  app: Express,
  order_code: string,
  status: 'paid' | 'failed',
  extra: Record<string, unknown> = {},
) {
  return request(app)
    .post('/api/webhooks/payment')
    .send({ provider: 'mock', order_code, status, ...extra });
}

export async function buy(agent: Agent, body: Record<string, unknown>) {
  return agent.post('/api/orders').send({ mode: 'medium', method: 'promptpay', seats: 1, kind: 'solo', ...body });
}

/** Host buys a team (or school) and pays with the mock webhook. Returns the paid order view. */
export async function buyGroup(app: Express, agent: Agent, kind: 'team' | 'school', seats: number, name = 'ทีมใบไม้') {
  const o = await buy(agent, { kind, seats, group_name: name });
  expect(o.status).toBe(201);
  await webhook(app, o.body.order.order_code, 'paid').expect(200);
  const v = await agent.get(`/api/orders/${o.body.order.id}`).expect(200);
  return v.body as { id: number; group: { id: number; join_code: string }; run_id: number };
}

// ── phase 2 (walk, check-in, admin stations) ────────────────────────────────────────────────

/** Signed-up player with a paid solo run (mock webhook). */
export async function paidSolo(app: Express, body: Record<string, unknown> = {}) {
  const p = await signUp(app);
  const o = (await buy(p.agent, body)).body.order;
  await webhook(app, o.order_code, 'paid').expect(200);
  const runId = (await p.agent.get(`/api/orders/${o.id}`)).body.run_id as number;
  return { ...p, runId };
}

/** The station's fixed QR text, signed with its current secret in the test DB. */
export async function stationQr(stationId: number): Promise<string> {
  const { stationQrText } = await import('../src/modules/checkins/qr');
  const [rows] = await getPool().query<any>('SELECT qr_secret FROM stations WHERE id = ?', [stationId]);
  return stationQrText(rows[0].qr_secret, stationId);
}

/** A play row written directly (phase 3 owns POST /plays). play_date = Bangkok date. */
export async function insertPlay(p: {
  userId: number;
  runId: number;
  stationId: number;
  step?: number;
  playDate?: string;
  reviewStatus?: string;
}) {
  const [r] = await getPool().query<any>(
    `INSERT INTO plays (user_id, run_id, station_id, game_type, play_mode, play_date, attempt_no, raw_score, step, atk, tier, duration_ms, review_status)
     VALUES (?, ?, ?, 'pitcher', 'medium', ?, 1, 0, ?, 400, 'seedling', 60000, ?)`,
    [p.userId, p.runId, p.stationId, p.playDate ?? TEST_DAY, p.step ?? 3, p.reviewStatus ?? 'none'],
  );
  return Number(r.insertId);
}

const STATION_COLS = 'id, active, closed_reason, fallback_game, force_fallback, lat, lng, qr_secret';
/** Snapshot the stations table (tests flip it); call the returned function to put it back. */
export async function snapshotStations() {
  const [rows] = await getPool().query<any>(`SELECT ${STATION_COLS} FROM stations`);
  return async () => {
    for (const r of rows as any[]) {
      await getPool().query(
        'UPDATE stations SET active = ?, closed_reason = ?, fallback_game = ?, force_fallback = ?, lat = ?, lng = ?, qr_secret = ? WHERE id = ?',
        [r.active, r.closed_reason, r.fallback_game, r.force_fallback, r.lat, r.lng, r.qr_secret, r.id],
      );
    }
  };
}

/** Staff account for tests (bcrypt cost 4: fast). Logins start with test_ and are removed by resetStaffData(). */
export async function createStaff(login: string, password: string, role: 'admin' | 'staff' = 'admin', active = true) {
  const bcrypt = (await import('bcryptjs')).default;
  const hash = await bcrypt.hash(password, 4);
  const [r] = await getPool().query<any>(
    `INSERT INTO staff_users (display_name, login, password_hash, role, active) VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role = VALUES(role), active = VALUES(active)`,
    [`ทดสอบ ${login}`, login, hash, role, active ? 1 : 0],
  );
  return Number(r.insertId);
}

export async function resetStaffData() {
  if (!/_test(_[a-z0-9]+)?$/.test(config().DB_NAME)) throw new Error('refusing to change a non-test database');
  await getPool().query("DELETE FROM staff_users WHERE LEFT(login, 5) = 'test_'");
  await getPool().query('TRUNCATE TABLE audit_log');
}

/** Signed-in staff agent. */
export async function staffAgent(app: Express, login: string, role: 'admin' | 'staff' = 'admin') {
  await createStaff(login, 'correct-horse-battery', role);
  const agent = request.agent(app);
  await agent.post('/api/admin/auth/login').send({ username: login, password: 'correct-horse-battery' }).expect(200);
  return agent;
}

// ── phase 3 (plays, cards, quiz) ────────────────────────────────────────────────────────────

/** Check in at a station (its QR) and return the check-in token. */
export async function checkinToken(agent: Agent, stationId: number): Promise<string> {
  const r = await agent.post('/api/checkins').send({ qr: await stationQr(stationId) });
  expect(r.status).toBe(200);
  return r.body.token as string;
}

let clientSeq = 0;
/** A POST /plays body; client_started_at defaults to 60 s before the (test) clock, client_play_id is unique. */
export function playBody(
  token: string,
  game: string,
  raw: Record<string, unknown>,
  opts: {
    is_fallback?: boolean;
    duration_ms?: number;
    client_started_at?: string;
    client_play_id?: string;
    events_digest?: Record<string, number> | null;
  } = {},
) {
  clientSeq += 1;
  const duration = opts.duration_ms ?? 40_000;
  return {
    checkin_token: token,
    game_type: game,
    is_fallback: opts.is_fallback ?? false,
    raw: { durationMs: duration, ...raw },
    duration_ms: duration,
    events_digest: opts.events_digest === undefined ? { taps: 20, maxTapsPerSecond: 3 } : opts.events_digest,
    client_started_at: opts.client_started_at ?? new Date(serverNow().getTime() - 60_000).toISOString(),
    client_play_id: opts.client_play_id ?? `test-play-${Date.now().toString(36)}-${clientSeq}`,
  };
}

/** Sum of the player's ledger (the balance by definition). */
export async function ledgerSum(userId: number): Promise<number> {
  const [rows] = await getPool().query<any>('SELECT COALESCE(SUM(delta),0) AS s FROM gp_ledger WHERE user_id = ?', [
    userId,
  ]);
  return Number(rows[0].s);
}

export async function pinnedFallback(stationId: number, wanted: number, mode: Mode = 'medium') {
  const { liveConfig } = await import('../src/modules/game-config/service');
  const { settings } = await import('../src/settings');
  const v = await liveConfig(getPool(), targetOfStation(stationId), serverNow());
  const game = v.config.fallback_game;
  if (game === null) throw new Error(`station ${stationId} has no fallback game`);
  const rules = withGameConfig(await settings(), v.config);
  for (let n = 0; n <= 100; n++) {
    const raw = { rawScore: n, extra: { pairsFound: n, flips: 0, seconds: 30 } };
    const step = scorePlay(game, { ...raw, durationMs: 60_000 }, mode, 'hero', rules).step;
    if (step === wanted) return { game, raw };
  }
  throw new Error(`no raw result gives step ${wanted} in ${game}`);
}

export async function completeCards(seasonId: number) {
  const words = { front_fact: 'x', traits: 'x', significance: 'x', did_you_know: 'x' };
  const quiz = { q: 'x?', choices: ['a', 'b'] };
  const all = <T>(v: T) => ({ th: v, en: v, zh: v });
  await getPool().query(
    `UPDATE plants p JOIN card_templates t ON t.plant_id = p.id
        SET p.name_en = COALESCE(p.name_en, 'x'), p.name_zh = COALESCE(p.name_zh, 'x'),
            p.location_th = COALESCE(p.location_th, 'x'), p.location_en = COALESCE(p.location_en, 'x'),
            p.location_zh = COALESCE(p.location_zh, 'x')
      WHERE t.season_id = ?`,
    [seasonId],
  );
  await getPool().query(
    `UPDATE card_templates
        SET content = JSON_MERGE_PATCH(?, COALESCE(content, '{}')), quiz = ?,
            station_facts = JSON_MERGE_PATCH(?, COALESCE(station_facts, '{}')),
            mascot_lines = JSON_MERGE_PATCH(?, COALESCE(mascot_lines, '{}'))
      WHERE season_id = ?`,
    [
      JSON.stringify(all(words)),
      JSON.stringify({ ...all(quiz), answer: 0 }),
      JSON.stringify(all(['1', '2', '3'])),
      JSON.stringify(all(['x'])),
      seasonId,
    ],
  );
}
