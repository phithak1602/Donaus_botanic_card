import { Router } from 'express';
import { z } from 'zod';
import type { AdminPinResetResponse, AdminPlayerLookup, AgeGroup } from '@bcq/shared';
import { getPool, q, tx } from '../../db';
import { audit } from '../../lib/audit';
import { requireStaff } from '../../lib/auth';
import { ah, bad, notFound } from '../../lib/errors';
import { parse } from '../../lib/http';
import { maskPhone, normalisePhone } from '../../lib/phone';
import { now } from '../../lib/time';
import { deletePinRow, getPinRow, issueTempCode } from '../auth/pin';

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

adminPlayersRouter.get(
  '/admin/phone-pins',
  requireStaff(),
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
  requireStaff(),
  ah(async (req, res) => {
    const phone = phoneOf(parse(z.object({ phone: z.string().max(30) }), req.body).phone);
    const players = await playersOf(phone);
    const row = await getPinRow(getPool(), phone);
    if (players.length === 0 && !row) throw notFound('NOT_FOUND');
    const target = `phone:${maskPhone(phone)}`;
    const actor = { actorType: 'staff' as const, actorId: req.staff!.sub, action: 'player.pin_reset', target };
    let out: AdminPinResetResponse;
    if (players.length === 0) {
      await tx(async (conn) => {
        await deletePinRow(conn, phone);
        await audit(conn, { ...actor, payload: { cleared: true } });
      });
      out = { temp_code: null, expires_at: null, cleared: true };
    } else {
      const issued = await tx(async (conn) => {
        const t = await issueTempCode(conn, phone, now());
        await audit(conn, { ...actor, payload: { cleared: false, players: players.length } });
        return t;
      });
      out = { temp_code: issued.code, expires_at: issued.expires_at.toISOString(), cleared: false };
    }
    res.json(out);
  }),
);
