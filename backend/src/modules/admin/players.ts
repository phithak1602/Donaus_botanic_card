import { Router } from 'express';
import { z } from 'zod';
import type {
  AdminPinResetResponse,
  AdminPlayerLookup,
  AdminPlayersDeleteResult,
  AdminTempPinResult,
  AgeGroup,
} from '@bcq/shared';
import type { PoolConnection } from 'mysql2/promise';
import { getPool, one, q, tx } from '../../db';
import { audit } from '../../lib/audit';
import { ah, bad, notFound } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { maskPhone, normalisePhone } from '../../lib/phone';
import { now } from '../../lib/time';
import { deletePinRow, getPinRow, issueTempCode } from '../auth/pin';
import { clearLeaderboardCache } from '../leaderboard/service';
import { countByPhone, erasePlayers } from '../users/service';
import { staffSession } from './staff';

export const adminPlayersRouter = Router();

function phoneOf(raw: unknown): string {
  const p = typeof raw === 'string' ? normalisePhone(raw) : null;
  if (!p) throw bad('PHONE_INVALID', 'Not a Thai mobile number');
  return p;
}

interface PlayerRow {
  id: number;
  nickname: string;
  age_group: AgeGroup;
  created_at: Date;
  cards: number;
}

function playersOf(phone: string): Promise<PlayerRow[]> {
  return q<PlayerRow>(
    getPool(),
    `SELECT u.id, u.nickname, u.age_group, u.created_at, COUNT(c.id) AS cards
       FROM users u LEFT JOIN user_cards c ON c.user_id = u.id
      WHERE u.phone = ? AND u.deleted_at IS NULL
      GROUP BY u.id, u.nickname, u.age_group, u.created_at
      ORDER BY u.id`,
    [phone],
  );
}

const pinReset = (staffId: number, phone: string) => ({
  actorType: 'staff' as const,
  actorId: staffId,
  action: 'player.pin_reset',
  target: `phone:${maskPhone(phone)}`,
});

async function giveTempCode(
  conn: PoolConnection,
  staffId: number,
  phone: string,
  players: number,
): Promise<AdminTempPinResult> {
  const issued = await issueTempCode(conn, phone, now());
  await audit(conn, { ...pinReset(staffId, phone), payload: { cleared: false, players } });
  return { temp_code: issued.code, expires_at: issued.expires_at.toISOString() };
}

adminPlayersRouter.get(
  '/admin/phone-pins',
  ...staffSession(),
  ah(async (req, res) => {
    const phone = phoneOf(req.query.phone);
    const [players, row] = await Promise.all([playersOf(phone), getPinRow(getPool(), phone)]);
    if (players.length === 0 && !row) throw notFound('NOT_FOUND');
    const at = now().getTime();
    const lockedUntil =
      row?.locked_until && new Date(row.locked_until).getTime() > at ? new Date(row.locked_until) : null;
    const out: AdminPlayerLookup = {
      phone_masked: maskPhone(phone),
      pin: lockedUntil ? 'locked' : row?.pin_hash ? 'set' : 'none',
      locked_until: lockedUntil ? lockedUntil.toISOString() : null,
      players: players.map((p) => ({
        nickname: p.nickname,
        age_group: p.age_group,
        created_at: new Date(p.created_at).toISOString(),
        cards: Number(p.cards),
      })),
    };
    res.json(out);
  }),
);

adminPlayersRouter.post(
  '/admin/phone-pins/reset',
  ...staffSession(),
  ah(async (req, res) => {
    const phone = phoneOf(parse(z.object({ phone: z.string().max(30) }), req.body).phone);
    const players = await playersOf(phone);
    const row = await getPinRow(getPool(), phone);
    if (players.length === 0 && !row) throw notFound('NOT_FOUND');
    const staffId = req.staff!.sub;
    const out: AdminPinResetResponse = await tx(async (conn) => {
      if (players.length) return { ...(await giveTempCode(conn, staffId, phone, players.length)), cleared: false };
      await deletePinRow(conn, phone);
      await audit(conn, { ...pinReset(staffId, phone), payload: { cleared: true } });
      return { temp_code: null, expires_at: null, cleared: true };
    });
    res.json(out);
  }),
);

adminPlayersRouter.post(
  '/admin/players/:id/temp-pin',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const out: AdminTempPinResult = await tx(async (conn) => {
      const u = await one<{ phone: string }>(
        conn,
        'SELECT phone FROM users WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
        [id],
      );
      if (!u) throw notFound('PLAYER_NOT_FOUND');
      return giveTempCode(conn, req.staff!.sub, u.phone, await countByPhone(conn, u.phone));
    });
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

const deleteBody = z
  .object({
    ids: z.array(z.number().int().positive()).min(1).max(50),
    reason: z.string().trim().min(3).max(255),
  })
  .strict();

adminPlayersRouter.post(
  '/admin/players/delete',
  ...staffSession(),
  ah(async (req, res) => {
    const body = parse(deleteBody, req.body);
    const ids = [...new Set(body.ids)].sort((a, b) => a - b);
    await tx(async (conn) => {
      const players = await q<{ id: number; phone: string }>(
        conn,
        'SELECT id, phone FROM users WHERE id IN (?) AND deleted_at IS NULL ORDER BY id FOR UPDATE',
        [ids],
      );
      if (players.length !== ids.length) throw notFound('PLAYER_NOT_FOUND');
      const gp = await q<{ user_id: number; gp: number }>(
        conn,
        'SELECT user_id, SUM(delta) AS gp FROM gp_ledger WHERE user_id IN (?) GROUP BY user_id',
        [ids],
      );
      const left = new Map(gp.map((r) => [Number(r.user_id), Number(r.gp)]));
      await erasePlayers(conn, players, now());
      for (const id of ids)
        await audit(conn, {
          actorType: 'staff',
          actorId: req.staff!.sub,
          action: 'player.delete',
          target: `user:${id}`,
          payload: { reason: body.reason, gp_left: left.get(id) ?? 0 },
        });
    });
    clearLeaderboardCache();
    const out: AdminPlayersDeleteResult = { ok: true, deleted: ids.length };
    res.json(out);
  }),
);
