// Socket.IO namespace /redemptions: RedeemQR learns at once that the shop confirmed (or that the QR expired).
// The handshake carries the bcq_player cookie; each socket joins its player's room, so a notice reaches every
// open tab of that player. Polling GET /redemptions/:token keeps working when sockets are blocked.
import type { Server, Socket } from 'socket.io';
import { REDEMPTION_EVENT, REDEMPTION_NAMESPACE, REDEMPTION_WATCH, type RedemptionStatus } from '@bcq/shared';
import { getPool } from '../../db';
import { COOKIE, verify, type PlayerClaims } from '../../lib/auth';
import { log } from '../../lib/log';
import { now } from '../../lib/time';
import { onRealtime, realtime } from '../../realtime';
import { byToken, statusView } from './service';

const room = (userId: number) => `u:${userId}`;

/** Value of one cookie from a raw Cookie header. */
export function cookieFrom(header: string | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    if (part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function playerOf(socket: Socket): PlayerClaims | null {
  const t = cookieFrom(socket.handshake.headers.cookie, COOKIE.player);
  return t ? verify<PlayerClaims>(t, 'player') : null;
}

onRealtime((io: Server) => {
  const nsp = io.of(REDEMPTION_NAMESPACE);
  nsp.use((socket, next) => {
    const p = playerOf(socket);
    if (!p) return next(new Error('NO_SESSION'));
    socket.data.playerId = p.sub;
    next();
  });
  nsp.on('connection', (socket) => {
    const userId = Number(socket.data.playerId);
    void socket.join(room(userId));
    socket.on(REDEMPTION_WATCH, async (msg: unknown, ack?: (v: RedemptionStatus | { error: string }) => void) => {
      if (typeof ack !== 'function') return;
      try {
        const token = typeof (msg as any)?.token === 'string' ? (msg as any).token : '';
        const r = token ? await byToken(getPool(), token) : null;
        if (!r || Number(r.user_id) !== userId) return ack({ error: 'REDEEM_NOT_FOUND' });
        ack(statusView(r, now()));
      } catch (err) {
        log.warn({ err }, 'redemption watch failed');
        ack({ error: 'SERVER_ERROR' });
      }
    });
  });
});

/** Push the QR's current status to its owner (after commit). Never throws. */
export async function notifyRedemption(token: string, extra: Partial<RedemptionStatus> = {}): Promise<void> {
  const io = realtime();
  if (!io) return;
  try {
    const r = await byToken(getPool(), token);
    if (!r) return;
    io.of(REDEMPTION_NAMESPACE)
      .to(room(Number(r.user_id)))
      .emit(REDEMPTION_EVENT, { ...statusView(r, now()), ...extra });
  } catch (err) {
    log.warn({ err, token: token.slice(0, 8) }, 'redemption notice failed');
  }
}
