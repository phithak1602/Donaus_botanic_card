// Socket.IO namespace /duel (07 "ดวล"). Handshake = bcq_player cookie; every socket joins its player's room so all
// tabs see the same match. Events and payloads: shared/src/api-duel.ts (DUEL_C2S / DUEL_S2C).
import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { BOT_LEVELS, DUEL_C2S, DUEL_NAMESPACE, DUEL_S2C, type DuelAckError, type DuelErrorCode } from '@bcq/shared';
import { getPool, one } from '../../db';
import { COOKIE, verify, type PlayerClaims } from '../../lib/auth';
import { log } from '../../lib/log';
import { onRealtime } from '../../realtime';
import { cookieFrom } from '../redemptions/realtime';
import {
  DuelError,
  cancelQueue,
  createRoom,
  enqueue,
  joinRoom,
  leaveRoom,
  liveMatchIds,
  matchOf,
  playBot,
  setEmitter,
  socketDown,
  socketUp,
  statusOf,
} from './hub';
import { abandonStale } from './service';

const room = (userId: number) => `u:${userId}`;

const roomJoin = z.object({ room_code: z.string().regex(/^\d{4}$/) });
const botBody = z.object({ level: z.enum(BOT_LEVELS as [string, ...string[]]) });
const matchIdBody = z.object({ match_id: z.number().int().positive() });
const pickBody = z
  .object({
    match_id: z.number().int().positive().optional(),
    slot: z.number().int().min(0).max(20).optional(),
    card_id: z.number().int().positive().optional(),
  })
  .refine((v) => v.slot != null || v.card_id != null);
const stickerBody = z.object({ sticker_id: z.number().int() });

/** Failed room-code guesses allowed per player per minute (stops brute-forcing 4-digit codes). */
const JOIN_FAILS_PER_MIN = 10;
const joinFails = new Map<number, { n: number; reset: number }>();

type Ack = (v: unknown) => void;
const fail = (error: DuelErrorCode, match_id?: number): DuelAckError => (match_id ? { ok: false, error, match_id } : { ok: false, error });

/** Wrap a handler: parse input, map DuelError/ZodError to an ack error, never throw into socket.io. */
function on(socket: Socket, event: string, fn: (userId: number, msg: unknown) => Promise<object> | object) {
  socket.on(event, async (msg: unknown, ack?: Ack) => {
    const reply = typeof ack === 'function' ? ack : typeof msg === 'function' ? (msg as Ack) : () => undefined;
    const body = typeof msg === 'function' ? undefined : msg;
    const userId = Number(socket.data.playerId);
    try {
      const out = await fn(userId, body ?? {});
      reply({ ok: true, ...out });
    } catch (err) {
      if (err instanceof DuelError) return reply(fail(err.code, err.matchId));
      if (err instanceof z.ZodError) return reply(fail('VALIDATION'));
      log.warn({ err, event }, 'duel socket handler failed');
      reply(fail('SERVER_ERROR'));
    }
  });
}

function requireMatch(userId: number, matchId?: number) {
  const m = matchOf(userId);
  if (!m || (matchId != null && m.id !== matchId)) throw new DuelError(matchId != null && !m ? 'MATCH_NOT_ACTIVE' : 'NOT_IN_MATCH', m?.id);
  return m;
}

onRealtime((io: Server) => {
  const nsp = io.of(DUEL_NAMESPACE);
  setEmitter((userId, event, payload) => {
    nsp.to(room(userId)).emit(event, payload);
  });
  // a restart loses live matches: close what the DB still shows as playing (no GP)
  abandonStale(getPool(), liveMatchIds()).catch((err) => log.warn({ err }, 'duel: abandon stale matches failed'));

  nsp.use(async (socket, next) => {
    try {
      const t = cookieFrom(socket.handshake.headers.cookie, COOKIE.player);
      const p = t ? verify<PlayerClaims>(t, 'player') : null;
      if (!p) return next(new Error('NO_SESSION'));
      const u = await one<{ id: number }>(getPool(), 'SELECT id FROM users WHERE id = ? AND deleted_at IS NULL', [p.sub]);
      if (!u) return next(new Error('NO_SESSION'));
      socket.data.playerId = Number(u.id);
      next();
    } catch {
      next(new Error('SERVER_ERROR'));
    }
  });

  nsp.on('connection', (socket) => {
    const userId = Number(socket.data.playerId);
    void socket.join(room(userId));
    socketUp(userId);
    socket.emit(DUEL_S2C.status, statusOf(userId));
    socket.on('disconnect', () => socketDown(userId));

    on(socket, DUEL_C2S.status, (u) => statusOf(u));

    on(socket, DUEL_C2S.roomCreate, (u) => createRoom(u));
    on(socket, DUEL_C2S.roomLeave, (u) => {
      leaveRoom(u);
      return {};
    });
    on(socket, DUEL_C2S.roomJoin, async (u, msg) => {
      const t = Date.now();
      const f = joinFails.get(u);
      if (f && f.reset > t && f.n >= JOIN_FAILS_PER_MIN) throw new DuelError('RATE_LIMITED');
      const { room_code } = roomJoin.parse(msg);
      try {
        return { match_id: await joinRoom(u, room_code) };
      } catch (err) {
        if (err instanceof DuelError && err.code === 'ROOM_NOT_FOUND') {
          const cur = f && f.reset > t ? f : { n: 0, reset: t + 60_000 };
          cur.n += 1;
          joinFails.set(u, cur);
        }
        throw err;
      }
    });

    on(socket, DUEL_C2S.queue, (u) => enqueue(u));
    on(socket, DUEL_C2S.cancel, (u) => {
      cancelQueue(u);
      return {};
    });
    on(socket, DUEL_C2S.bot, async (u, msg) => {
      const { level } = botBody.parse(msg);
      return { match_id: await playBot(u, level as (typeof BOT_LEVELS)[number]) };
    });

    on(socket, DUEL_C2S.state, (u, msg) => {
      const { match_id } = matchIdBody.parse(msg);
      const m = matchOf(u);
      if (!m || m.id !== match_id) throw new DuelError('MATCH_NOT_ACTIVE', m?.id);
      return m.snapshot(u)!;
    });
    on(socket, DUEL_C2S.pick, (u, msg) => {
      const b = pickBody.parse(msg);
      const m = requireMatch(u, b.match_id);
      const r = m.pick(u, { slot: b.slot, card_id: b.card_id });
      if ('error' in r) throw new DuelError(r.error as DuelErrorCode, m.id);
      return r;
    });
    on(socket, DUEL_C2S.sticker, (u, msg) => {
      const { sticker_id } = stickerBody.parse(msg);
      const m = requireMatch(u);
      const e = m.sticker(u, sticker_id);
      if (e) throw new DuelError(e as DuelErrorCode, m.id);
      return {};
    });
    on(socket, DUEL_C2S.leave, (u) => {
      const m = requireMatch(u);
      m.leave(u);
      return { match_id: m.id };
    });
  });
});
