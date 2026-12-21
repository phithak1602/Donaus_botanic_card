// Players: create after the phone PIN (POST /users), profile (GET/PATCH /me), delete account (DELETE /me).
import { Router } from 'express';
import { z } from 'zod';
import { checkNickname, LANGS } from '@bcq/shared';
import { exec, getPool, q, tx } from '../../db';
import { clearPending, clearSession, requirePending, requirePlayer, setSession } from '../../lib/auth';
import { ah, bad, conflict } from '../../lib/errors';
import { parse } from '../../lib/http';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { clearLeaderboardCache } from '../leaderboard/service';
import { erasePlayers, getUser, prefsOf, sessionUser, toMe } from './service';

export const usersRouter = Router();

function nicknameOrThrow(raw: string): string {
  const c = checkNickname(raw);
  if (!c.ok) throw bad('NICKNAME_NOT_ALLOWED', 'Nickname not allowed', { reason: c.code });
  return c.value;
}

const prefsSchema = z
  .object({
    text_size: z.enum(['normal', 'large', 'xlarge']),
    high_contrast: z.boolean(),
    reduce_motion: z.boolean(),
    sun_mode: z.boolean(),
    family_mode: z.boolean(),
    sound: z.boolean(),
    vibration: z.boolean(),
  })
  .partial()
  .strict();

// ── POST /users ─────────────────────────────────────────────────────────────────────────────
const createBody = z.object({
  nickname: z.string().max(100),
  age_group: z.enum(['adult', 'under15']),
  guardian_consent: z.boolean(),
  consent: z.literal(true),
  locale: z.enum(LANGS).optional(),
});

usersRouter.post(
  '/users',
  requirePending,
  ah(async (req, res) => {
    const body = parse(createBody, req.body);
    if (body.age_group === 'under15' && body.guardian_consent !== true) throw bad('GUARDIAN_CONSENT_REQUIRED');
    const nickname = nicknameOrThrow(body.nickname);
    const phone = req.pending!.phone;
    const s = await settings();
    const at = now();
    const id = await tx(async (conn) => {
      // lock this phone's players so two registrations cannot pass the limit together
      const rows = await q(conn, 'SELECT id FROM users WHERE phone = ? AND deleted_at IS NULL FOR UPDATE', [phone]);
      if (rows.length >= s.max_players_per_phone)
        throw conflict('PHONE_PLAYER_LIMIT', `This phone already has ${s.max_players_per_phone} players`, {
          max: s.max_players_per_phone,
        });
      const r = await exec(
        conn,
        `INSERT INTO users (nickname, phone, age_group, guardian_consent_at, consent_at, locale, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [nickname, phone, body.age_group, body.age_group === 'under15' ? at : null, at, body.locale ?? 'th', at],
      );
      return r.insertId;
    });
    const u = await getUser(getPool(), id);
    setSession(res, { aud: 'player', sub: id });
    // bcq_pending stays (10 min) so a parent can add another child without entering the PIN again
    res.status(201).json({ player: await toMe(getPool(), u!) });
  }),
);

// ── GET /me ─────────────────────────────────────────────────────────────────────────────────
usersRouter.get(
  '/me',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    res.json(await toMe(db, await sessionUser(db, req.player?.sub)));
  }),
);

// ── PATCH /me ───────────────────────────────────────────────────────────────────────────────
const patchBody = z.object({
  nickname: z.string().max(100).optional(),
  locale: z.enum(LANGS).optional(),
  prefs: prefsSchema.optional(),
});

usersRouter.patch(
  '/me',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const body = parse(patchBody, req.body);
    const sets: string[] = [];
    const params: unknown[] = [];
    if (body.nickname !== undefined) {
      sets.push('nickname = ?', 'rename_notice_at = NULL');
      params.push(nicknameOrThrow(body.nickname));
    }
    if (body.locale) {
      sets.push('locale = ?');
      params.push(body.locale);
    }
    if (body.prefs) {
      sets.push('prefs = ?');
      params.push(JSON.stringify({ ...prefsOf(u), ...body.prefs }));
    }
    if (sets.length) await exec(db, `UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, u.id]);
    res.json(await toMe(db, (await getUser(db, Number(u.id)))!));
  }),
);

usersRouter.post(
  '/me/rename-notice/ack',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    await exec(db, 'UPDATE users SET rename_notice_at = NULL WHERE id = ?', [u.id]);
    res.json({ ok: true });
  }),
);

// ── DELETE /me ──────────────────────────────────────────────────────────────────────────────
// Personal data goes (nickname, phone, prefs, OTP rows, the phone's PIN with its last player); runs, orders, ledger, cards stay for the
// accounts, linked only to the anonymous row.
usersRouter.delete(
  '/me',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    await tx((conn) => erasePlayers(conn, [u], now()));
    clearLeaderboardCache();
    clearSession(res, 'player');
    clearPending(res);
    res.json({ ok: true });
  }),
);
