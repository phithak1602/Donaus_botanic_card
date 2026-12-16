// Phone + PIN sign-in (replaced SMS OTP 2026-12-16; 04 §7.1, 07). One phone may hold several players (children use a parent's number).
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { ipKeyGenerator } from 'express-rate-limit';
import { z } from 'zod';
import { HANDOFF_PARAM, WEB_MANIFEST, type HandoffResponse, type PlayerChoice, type PlayersResponse, type TransferResponse, type VerifyResponse } from '@bcq/shared';
import { getPool, q, tx } from '../../db';
import { HANDOFF_TTL_SECONDS, TRANSFER_TTL_SECONDS, clearPending, clearSession, requirePending, requirePlayer, requireSetPinPending, setPending, setSession, sign, verify, type HandoffClaims, type TransferClaims } from '../../lib/auth';
import { AppError, ah, bad, conflict, notFound, unauthorized } from '../../lib/errors';
import { limiter, parse } from '../../lib/http';
import { normalisePhone } from '../../lib/phone';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { countByPhone, getUser, toMe, usersByPhone, type UserRow } from '../users/service';
import { PIN_RE, assertStrongPin, checkPin, getPinRow, setPinHash, tempCodeLive, type PinCheck } from './pin';
import { stationsDone, stationsTotal, usableRun } from '../runs/service';


export const authRouter = Router();

const ipKey = (req: any) => ipKeyGenerator(req.ip ?? '');
const verifyPerIp = limiter({ windowMs: 10 * 60_000, limit: 30, key: (req) => `verify:${ipKey(req)}` });

const phoneOf = (raw: unknown) => {
  const p = normalisePhone(raw);
  if (!p) throw bad('PHONE_INVALID', 'Not a Thai mobile number');
  return p;
};

/** Signs the player in. */
async function startSession(res: any, u: UserRow) {
  const db = getPool();
  setSession(res, { aud: 'player', sub: Number(u.id) });
  return toMe(db, u);
}

async function choices(users: UserRow[]): Promise<PlayerChoice[]> {
  const db = getPool();
  const at = now();
  const total = await stationsTotal(db);
  const ids = users.map((u) => Number(u.id));
  const cardRows = ids.length
    ? await q<{ user_id: number; n: number }>(db, 'SELECT user_id, COUNT(*) AS n FROM user_cards WHERE user_id IN (?) GROUP BY user_id', [ids])
    : [];
  const cards = new Map(cardRows.map((r) => [Number(r.user_id), Number(r.n)]));
  const out: PlayerChoice[] = [];
  for (const u of users) {
    const run = await usableRun(db, Number(u.id), at);
    const done = run ? ((await stationsDone(db, [Number(run.id)])).get(Number(run.id)) ?? 0) : 0;
    out.push({
      id: Number(u.id),
      nickname: u.nickname,
      age_group: u.age_group,
      run_today: run ? { done, total } : null,
      cards: cards.get(Number(u.id)) ?? 0,
    });
  }
  return out;
}

// ── phone + PIN (replaced SMS OTP, 2026-12-16) ─────────────────────────────────────────────
const pinField = z.string().trim().regex(PIN_RE);
const ipOf = (req: { ip?: string }) => (req.ip ?? '').slice(0, 45);

function pinFailure(c: PinCheck): never {
  if (c.result === 'PIN_LOCKED') throw new AppError('PIN_LOCKED', 423, 'Too many wrong PINs', { locked_until: c.locked_until.toISOString() });
  throw bad(c.result);
}

/** new / session / choose for a phone whose PIN was just accepted. */
async function afterPin(res: any, phone: string, intent: 'login' | 'register'): Promise<VerifyResponse> {
  const db = getPool();
  const s = await settings();
  const users = await usersByPhone(db, phone);
  if (users.length === 0) {
    setPending(res, phone);
    return { kind: 'new', existing: 0 };
  }
  if (users.length === 1 && intent === 'login') return { kind: 'session', player: await startSession(res, users[0]) };
  setPending(res, phone);
  return { kind: 'choose', players: await choices(users), can_add: users.length < s.max_players_per_phone };
}

authRouter.post('/auth/otp', (_req, _res, next) => next(new AppError('APP_UPDATED', 410, 'Sign-in now uses a PIN')));
authRouter.post('/auth/verify', (_req, _res, next) => next(new AppError('APP_UPDATED', 410, 'Sign-in now uses a PIN')));

// ── POST /auth/pin/register ─────────────────────────────────────────────────────────────────
authRouter.post(
  '/auth/pin/register',
  verifyPerIp,
  ah(async (req, res) => {
    const body = parse(z.object({ phone: z.string().max(30), pin: pinField }), req.body);
    const phone = phoneOf(body.phone);
    const at = now();
    const hasUsers = (await countByPhone(getPool(), phone)) > 0;
    const existing = await getPinRow(getPool(), phone);
    if (existing?.pin_hash) {
      const c = await tx((conn) => checkPin(conn, phone, body.pin, at, ipOf(req), hasUsers));
      if (c.result === 'PIN_LOCKED') pinFailure(c);
      if (c.result !== 'ok') {
        if (hasUsers) throw conflict('PHONE_TAKEN', 'This phone already has an account');
        pinFailure(c);
      }
      res.json(await afterPin(res, phone, 'register'));
      return;
    }
    if (hasUsers) throw conflict('PHONE_TAKEN', 'This phone already has an account');
    assertStrongPin(body.pin);
    await setPinHash(getPool(), phone, body.pin, at);
    res.json(await afterPin(res, phone, 'register'));
  }),
);

// ── POST /auth/pin/verify ───────────────────────────────────────────────────────────────────
authRouter.post(
  '/auth/pin/verify',
  verifyPerIp,
  ah(async (req, res) => {
    const body = parse(z.object({ phone: z.string().max(30), pin: pinField, intent: z.enum(['login', 'register']) }), req.body);
    const phone = phoneOf(body.phone);
    const hasUsers = (await countByPhone(getPool(), phone)) > 0;
    const c = await tx((conn) => checkPin(conn, phone, body.pin, now(), ipOf(req), hasUsers));
    if (c.result === 'temp') {
      setPending(res, phone, { setPin: true });
      const out: VerifyResponse = { kind: 'set_pin' };
      res.json(out);
      return;
    }
    if (c.result !== 'ok') pinFailure(c);
    res.json(await afterPin(res, phone, body.intent));
  }),
);

// ── POST /auth/pin/set (after a temp code) ──────────────────────────────────────────────────
authRouter.post(
  '/auth/pin/set',
  requireSetPinPending,
  ah(async (req, res) => {
    const body = parse(z.object({ pin: pinField }), req.body);
    const phone = req.pending!.phone;
    assertStrongPin(body.pin);
    const at = now();
    const live = await tx(async (conn) => {
      if (!tempCodeLive(await getPinRow(conn, phone, true), at)) return false;
      await setPinHash(conn, phone, body.pin, at);
      return true;
    });
    if (!live) {
      clearPending(res);
      throw unauthorized('NO_PENDING');
    }
    clearPending(res);
    res.json(await afterPin(res, phone, 'login'));
  }),
);

// ── POST /auth/select-player ────────────────────────────────────────────────────────────────
authRouter.post(
  '/auth/select-player',
  requirePending,
  ah(async (req, res) => {
    const body = parse(z.object({ player_id: z.coerce.number().int().positive() }), req.body);
    const u = await getUser(getPool(), body.player_id);
    if (!u || u.phone !== req.pending!.phone) throw notFound('PLAYER_NOT_FOUND');
    // the pending cookie is kept (10 min) so "add a player on this phone" still works right after
    res.json({ player: await startSession(res, u) });
  }),
);

// ── sign-in hand-off to the home-screen app ─────────────────────────────────────────────────
// iOS gives an app added to the home screen its own cookies, so it opened signed out and the player registered again
// (owner's test, 2026-12-08). The signed-in Safari page asks for a code (2 h) and points <link rel=manifest> at a copy
// whose start_url carries it; the app opens /?handoff=<code> and redeems it for a session of the same player.
authRouter.post(
  '/auth/handoff',
  requirePlayer,
  ah(async (req, res) => {
    const u = await getUser(getPool(), Number(req.player!.sub));
    if (!u) throw notFound('PLAYER_NOT_FOUND');
    const code = sign({ aud: 'handoff', sub: Number(u.id), jti: randomUUID() });
    const out: HandoffResponse = {
      code,
      expires_in: HANDOFF_TTL_SECONDS,
      manifest_url: `/api/auth/handoff/manifest.webmanifest?code=${encodeURIComponent(code)}`,
    };
    res.json(out);
  }),
);

authRouter.get('/auth/handoff/manifest.webmanifest', (req, res) => {
  // a bad / old code gives the plain manifest (the app then opens signed out, as before)
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const ok = code && verify<HandoffClaims>(code, 'handoff');
  res.type('application/manifest+json').set('Cache-Control', 'no-store');
  res.send(JSON.stringify({ ...WEB_MANIFEST, start_url: ok ? `/?${HANDOFF_PARAM}=${encodeURIComponent(code)}` : '/' }));
});

authRouter.post(
  '/auth/handoff/redeem',
  limiter({ windowMs: 10 * 60_000, limit: 20, key: ipKey }),
  ah(async (req, res) => {
    const { code } = parse(z.object({ code: z.string().min(10).max(1000) }), req.body);
    const claims = verify<HandoffClaims>(code, 'handoff');
    if (!claims?.jti) throw bad('HANDOFF_INVALID', 'The sign-in link is not valid any more');
    const u = await getUser(getPool(), claims.sub);
    if (!u) throw bad('HANDOFF_INVALID', 'The sign-in link is not valid any more');
    const until = (claims.exp ?? Math.floor(Date.now() / 1000) + HANDOFF_TTL_SECONDS) * 1000;
    if (!claimHandoff(claims.jti, until)) throw bad('HANDOFF_INVALID', 'The sign-in link was used already');
    res.json({ player: await startSession(res, u) });
  }),
);

authRouter.get(
  '/auth/players',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    const u = await getUser(db, Number(req.player!.sub));
    if (!u) throw notFound('PLAYER_NOT_FOUND');
    const out: PlayersResponse = { players: await choices(await usersByPhone(db, u.phone)), current: Number(u.id) };
    res.json(out);
  }),
);

authRouter.post(
  '/auth/switch',
  requirePlayer,
  ah(async (req, res) => {
    const body = parse(z.object({ player_id: z.coerce.number().int().positive() }), req.body);
    const db = getPool();
    const from = await getUser(db, Number(req.player!.sub));
    const to = await getUser(db, body.player_id);
    if (!from || !to || to.phone !== from.phone) throw notFound('PLAYER_NOT_FOUND');
    setSession(res, { aud: 'player', sub: Number(to.id) });
    res.json({ player: await toMe(db, to) });
  }),
);

const SEEN_MAX = 10_000;
const transfersUsed = new Map<string, number>();
const handoffsUsed = new Map<string, number>();

function claimOnce(seen: Map<string, number>, jti: string, expiresAtMs: number, nowMs: number): boolean {
  for (const [k, until] of seen) if (until <= nowMs) seen.delete(k);
  if (seen.has(jti) || seen.size >= SEEN_MAX) return false;
  seen.set(jti, expiresAtMs);
  return true;
}

export const claimTransfer = (jti: string, expiresAtMs: number, nowMs = Date.now()) => claimOnce(transfersUsed, jti, expiresAtMs, nowMs);
export const claimHandoff = (jti: string, expiresAtMs: number, nowMs = Date.now()) => claimOnce(handoffsUsed, jti, expiresAtMs, nowMs);

authRouter.post(
  '/auth/transfer',
  requirePlayer,
  limiter({ windowMs: 10 * 60_000, limit: 10, key: (req) => `transfer:${req.player?.sub ?? ipKey(req)}` }),
  ah(async (req, res) => {
    const u = await getUser(getPool(), Number(req.player!.sub));
    if (!u) throw notFound('PLAYER_NOT_FOUND');
    const out: TransferResponse = {
      code: sign({ aud: 'transfer', sub: Number(u.id), jti: randomUUID() }),
      expires_in: TRANSFER_TTL_SECONDS,
    };
    res.json(out);
  }),
);

authRouter.post(
  '/auth/transfer/redeem',
  limiter({ windowMs: 10 * 60_000, limit: 20, key: (req) => `transfer-redeem:${ipKey(req)}` }),
  ah(async (req, res) => {
    const { code } = parse(z.object({ code: z.string().min(10).max(1000) }), req.body);
    const claims = verify<TransferClaims>(code, 'transfer');
    if (!claims?.jti) throw bad('TRANSFER_INVALID', 'The QR code is not valid any more');
    const db = getPool();
    const u = await getUser(db, claims.sub);
    if (!u) throw bad('TRANSFER_INVALID', 'The QR code is not valid any more');
    const until = (claims.exp ?? Math.floor(Date.now() / 1000) + TRANSFER_TTL_SECONDS) * 1000;
    if (!claimTransfer(claims.jti, until)) throw bad('TRANSFER_INVALID', 'The QR code was used already');
    setSession(res, { aud: 'player', sub: Number(u.id) });
    res.json({ player: await toMe(db, u) });
  }),
);

// ── POST /auth/logout ───────────────────────────────────────────────────────────────────────
authRouter.post('/auth/logout', (_req, res) => {
  clearSession(res, 'player');
  clearPending(res);
  res.json({ ok: true });
});

