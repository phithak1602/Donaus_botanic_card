// In-memory duel lobby (single pm2 process, no Redis): friend rooms (4-digit codes), the random queue, bots and
// live matches. One player = at most one activity (queue | room | match) at a time, across all their tabs.
import { randomInt } from 'node:crypto';
import type {
  BotLevel,
  DuelActivity,
  DuelErrorCode,
  DuelMode,
  DuelSlotCard,
  DuelStatusEvent,
  MatchEndEvent,
  Settings,
} from '@bcq/shared';
import { DUEL_S2C, withinBand } from '@bcq/shared';
import { config } from '../../config';
import { getPool, one } from '../../db';
import { log } from '../../lib/log';
import { settings } from '../../settings';
import { duelConfig, type DuelConfig } from './config';
import { botDeck, loadDeck } from './deck';
import { Match, type EndInfo } from './engine';
import { createMatchRow, duelGpToday, finishMatch, gpBalance } from './service';

export class DuelError extends Error {
  constructor(
    public code: DuelErrorCode,
    public matchId?: number,
  ) {
    super(code);
  }
}

interface Room {
  code: string;
  hostId: number;
  expiresAt: number;
  timer: NodeJS.Timeout;
}

interface QueueEntry {
  userId: number;
  deckAtk: number;
  since: number;
  until: number;
  timer: NodeJS.Timeout;
}

type Activity = { kind: 'queue'; entry: QueueEntry } | { kind: 'room'; room: Room } | { kind: 'match'; match: Match } | { kind: 'starting' };

const activities = new Map<number, Activity>();
const rooms = new Map<string, Room>();
const queue: QueueEntry[] = [];
const matches = new Map<number, Match>();
const socketCount = new Map<number, number>();

type Emit = (userId: number, event: string, payload: unknown) => void;
let emitFn: Emit = () => undefined;
export function setEmitter(fn: Emit) {
  emitFn = fn;
}
const emit: Emit = (u, e, p) => emitFn(u, e, p);

const iso = (ms: number) => new Date(ms).toISOString();
const roomQr = (code: string) => `${config().PUBLIC_BASE_URL.replace(/\/+$/, '')}/duel/room?code=${code}`;

// ── status ──────────────────────────────────────────────────────────────────────────────────

export function activityOf(userId: number): DuelActivity | null {
  const a = activities.get(userId);
  if (!a || a.kind === 'starting') return null;
  if (a.kind === 'queue') return { kind: 'queue', since: iso(a.entry.since), until: iso(a.entry.until) };
  if (a.kind === 'room') return { kind: 'room', room_code: a.room.code, qr_text: roomQr(a.room.code), expires_at: iso(a.room.expiresAt) };
  return { kind: 'match', match_id: a.match.id };
}

export function statusOf(userId: number): DuelStatusEvent {
  return { active: activityOf(userId), server_now: iso(Date.now()) };
}

function pushStatus(userId: number) {
  emit(userId, DUEL_S2C.status, statusOf(userId));
}

export function matchOf(userId: number): Match | null {
  const a = activities.get(userId);
  return a?.kind === 'match' ? a.match : null;
}

export const isConnected = (userId: number) => (socketCount.get(userId) ?? 0) > 0;

// ── leaving waiting states ─────────────────────────────────────────────────────────────────

function dropQueue(userId: number) {
  const i = queue.findIndex((e) => e.userId === userId);
  if (i >= 0) {
    clearTimeout(queue[i].timer);
    queue.splice(i, 1);
  }
  if (activities.get(userId)?.kind === 'queue') activities.delete(userId);
}

function dropRoom(code: string) {
  const r = rooms.get(code);
  if (!r) return;
  clearTimeout(r.timer);
  rooms.delete(code);
  const a = activities.get(r.hostId);
  if (a?.kind === 'room' && a.room.code === code) activities.delete(r.hostId);
}

/** Leave the queue / own room before something new; refuses while a match runs. */
function freeFor(userId: number) {
  const a = activities.get(userId);
  if (!a) return;
  if (a.kind === 'match') throw new DuelError('ALREADY_IN_MATCH', a.match.id);
  if (a.kind === 'starting') throw new DuelError('ALREADY_IN_MATCH');
  if (a.kind === 'queue') dropQueue(userId);
  if (a.kind === 'room') dropRoom(a.room.code);
}

// ── rooms ───────────────────────────────────────────────────────────────────────────────────

export async function createRoom(userId: number) {
  freeFor(userId);
  const c = duelConfig(await settings());
  freeFor(userId); // still free after the await
  let code = '';
  for (let i = 0; i < 50 && !code; i += 1) {
    const x = String(randomInt(1000, 10000));
    if (!rooms.has(x)) code = x;
  }
  if (!code) throw new DuelError('ROOM_BUSY');
  const expiresAt = Date.now() + c.ms.roomTtlMs;
  const room: Room = {
    code,
    hostId: userId,
    expiresAt,
    timer: setTimeout(() => {
      if (rooms.get(code) !== room) return;
      dropRoom(code);
      emit(userId, DUEL_S2C.roomExpired, { room_code: code });
      pushStatus(userId);
    }, c.ms.roomTtlMs),
  };
  rooms.set(code, room);
  activities.set(userId, { kind: 'room', room });
  pushStatus(userId);
  return { room_code: code, qr_text: roomQr(code), expires_at: iso(expiresAt), server_now: iso(Date.now()) };
}

export function leaveRoom(userId: number) {
  const a = activities.get(userId);
  if (a?.kind === 'room') {
    dropRoom(a.room.code);
    pushStatus(userId);
  }
}

export async function joinRoom(userId: number, code: string): Promise<number> {
  const room = rooms.get(code);
  if (!room) throw new DuelError('ROOM_NOT_FOUND');
  if (room.hostId === userId) throw new DuelError('ROOM_OWN');
  if (!isConnected(room.hostId)) throw new DuelError('ROOM_HOST_AWAY');
  freeFor(userId);
  dropRoom(code);
  return startMatch('friend', room.hostId, userId, null, code);
}

// ── random queue ────────────────────────────────────────────────────────────────────────────

export async function enqueue(userId: number) {
  freeFor(userId);
  const s = await settings();
  const c = duelConfig(s);
  const deck = await loadDeck(getPool(), userId, c);
  freeFor(userId);
  const deckAtk = deck.cards.reduce((n, x) => n + x.atk, 0);
  const partner = queue.find((e) => e.userId !== userId && withinBand(e.deckAtk, deckAtk, c.duel.match_atk_band_pct));
  const since = Date.now();
  const until = since + c.ms.queueWaitMs;
  if (partner) {
    dropQueue(partner.userId);
    void startMatch('random', partner.userId, userId, null, null).catch(() => undefined);
    return queueAck(since, until, deckAtk);
  }
  const entry: QueueEntry = {
    userId,
    deckAtk,
    since,
    until,
    timer: setTimeout(() => {
      if (!queue.includes(entry)) return;
      dropQueue(userId);
      emit(userId, DUEL_S2C.queueTimeout, { waited_seconds: Math.round(c.ms.queueWaitMs / 1000), suggest_bot: 'medium' });
      pushStatus(userId);
    }, c.ms.queueWaitMs),
  };
  queue.push(entry);
  activities.set(userId, { kind: 'queue', entry });
  pushStatus(userId);
  return queueAck(since, until, deckAtk);
}

const queueAck = (since: number, until: number, deckAtk: number) => ({
  since: iso(since),
  until: iso(until),
  queued_at: iso(since),
  deck_atk: deckAtk,
  server_now: iso(Date.now()),
});

export function cancelQueue(userId: number) {
  if (activities.get(userId)?.kind === 'queue') {
    dropQueue(userId);
    pushStatus(userId);
  }
}

// ── bots ────────────────────────────────────────────────────────────────────────────────────

export async function playBot(userId: number, level: BotLevel): Promise<number> {
  freeFor(userId);
  return startMatch('bot', userId, null, level, null);
}

// ── matches ─────────────────────────────────────────────────────────────────────────────────

async function nicknameOf(userId: number): Promise<string | null> {
  const u = await one<{ nickname: string; nickname_status: string }>(getPool(), 'SELECT nickname, nickname_status FROM users WHERE id = ?', [userId]);
  if (!u) return null;
  return u.nickname_status === 'reported' ? null : u.nickname;
}

async function startMatch(mode: DuelMode, p1: number, p2: number | null, botLevel: BotLevel | null, roomCode: string | null): Promise<number> {
  const ids = [p1, p2].filter((x): x is number => x != null);
  for (const u of ids) activities.set(u, { kind: 'starting' });
  try {
    const s: Settings = await settings();
    const c: DuelConfig = duelConfig(s);
    const db = getPool();
    const d1 = await loadDeck(db, p1, c);
    const seed = randomInt(0, 2 ** 31);
    let d2: DuelSlotCard[];
    if (p2 != null) d2 = (await loadDeck(db, p2, c)).cards;
    else d2 = await botDeck(db, d1.cards, botLevel ?? 'easy', seed, c);
    const id = await createMatchRow(db, {
      mode,
      roomCode,
      botLevel,
      p1,
      p2,
      p1Deck: d1.cards,
      p2Deck: d2,
      habitat: c.duel.habitat_bonus,
    });
    const m = new Match(
      id,
      mode,
      botLevel,
      { userId: p1, nickname: await nicknameOf(p1), botLevel: null, hand: d1.cards },
      { userId: p2, nickname: p2 != null ? await nicknameOf(p2) : null, botLevel: p2 == null ? (botLevel ?? 'easy') : null, hand: d2 },
      c,
      { emit, finish: (mm, end) => onFinish(mm, end, s, c) },
      seed,
      isConnected,
    );
    matches.set(id, m);
    for (const u of ids) {
      activities.set(u, { kind: 'match', match: m });
      pushStatus(u);
    }
    m.start();
    return id;
  } catch (err) {
    for (const u of ids) {
      if (activities.get(u)?.kind === 'starting') activities.delete(u);
      emit(u, DUEL_S2C.error, { code: 'SERVER_ERROR' });
      pushStatus(u);
    }
    log.error({ err, mode }, 'duel: match start failed');
    throw new DuelError('SERVER_ERROR');
  }
}

async function onFinish(m: Match, end: EndInfo, s: Settings, c: DuelConfig) {
  let gp = 0;
  let winnerUserId: number | null = null;
  let saved = true;
  try {
    const r = await finishMatch(m, end, s, c);
    gp = r.gp;
    winnerUserId = r.winnerUserId;
  } catch (err) {
    saved = false;
    log.error({ err, match: m.id }, 'duel: saving the match failed');
  }
  matches.delete(m.id);
  for (const u of m.userIds()) {
    const a = activities.get(u);
    if (a?.kind === 'match' && a.match === m) activities.delete(u);
  }
  for (const u of m.userIds()) {
    try {
      const db = getPool();
      const today = await duelGpToday(db, u, s, c);
      const ev: MatchEndEvent = {
        match_id: m.id,
        result: m.outcomeOf(u),
        reason: end.reason,
        score: m.scoreOf(u),
        sudden_death: m.hadSuddenDeath,
        is_bot: m.isBot,
        gp_awarded: u === winnerUserId ? gp : 0,
        gp_balance: await gpBalance(db, u),
        gp_today: today,
        daily_cap_left: today.left,
        server_now: iso(Date.now()),
      };
      if (!saved) emit(u, DUEL_S2C.error, { code: 'SAVE_FAILED', match_id: m.id });
      emit(u, DUEL_S2C.end, ev);
      pushStatus(u);
    } catch (err) {
      log.warn({ err, match: m.id }, 'duel: end notice failed');
    }
  }
}

export function liveMatch(id: number): Match | null {
  return matches.get(id) ?? null;
}

export const liveMatchIds = () => [...matches.keys()];

// ── sockets coming and going ────────────────────────────────────────────────────────────────

export function socketUp(userId: number) {
  socketCount.set(userId, (socketCount.get(userId) ?? 0) + 1);
  matchOf(userId)?.setConnected(userId, true);
}

export function socketDown(userId: number) {
  const n = Math.max(0, (socketCount.get(userId) ?? 0) - 1);
  if (n) {
    socketCount.set(userId, n);
    return;
  }
  socketCount.delete(userId);
  // the last tab closed: leave the random queue (a ghost must not be matched); rooms live until their TTL
  if (activities.get(userId)?.kind === 'queue') dropQueue(userId);
  matchOf(userId)?.setConnected(userId, false);
}

/** Tests / shutdown: stop every timer and forget all state (matches are not saved). */
export function resetDuelHub() {
  for (const m of matches.values()) m.dispose();
  for (const r of rooms.values()) clearTimeout(r.timer);
  for (const e of queue) clearTimeout(e.timer);
  matches.clear();
  rooms.clear();
  queue.length = 0;
  activities.clear();
  socketCount.clear();
}
