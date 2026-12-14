// Phone + OTP sign-in (04 §7.1, 07). One phone may hold several players (children use a parent's number).
import { Router } from 'express';
import { randomInt, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { ipKeyGenerator } from 'express-rate-limit';
import { z } from 'zod';
import { HANDOFF_PARAM, WEB_MANIFEST, type HandoffResponse, type OtpResponse, type PlayerChoice, type PlayersResponse, type TransferResponse, type VerifyResponse } from '@bcq/shared';
import { config, testShortcuts } from '../../config';
import { exec, getPool, one, q, tx } from '../../db';
import { HANDOFF_TTL_SECONDS, TRANSFER_TTL_SECONDS, clearPending, clearSession, requirePending, requirePlayer, setPending, setSession, sign, verify, type HandoffClaims, type TransferClaims } from '../../lib/auth';
import { ah, bad, notFound } from '../../lib/errors';
import { limiter, parse } from '../../lib/http';
import { normalisePhone } from '../../lib/phone';
import { smsProvider } from '../../lib/sms';
import { addMinutes, now } from '../../lib/time';
import { settings } from '../../settings';
import { getUser, toMe, usersByPhone, type UserRow } from '../users/service';
import { stationsDone, stationsTotal, usableRun } from '../runs/service';

// No setting exists for these; documented in the phase-1 report.
export const OTP_TTL_MINUTES = 5;
export const OTP_MAX_ATTEMPTS = 5;
/** advisory wait the Login/Register pages show before "send again" (the hard limit is 3 per 10 min) */
export const OTP_RESEND_SECONDS = 60;
const OTP_BCRYPT_COST = 8;

export const authRouter = Router();

const ipKey = (req: any) => ipKeyGenerator(req.ip ?? '');
const otpPerPhone = limiter({
  windowMs: 10 * 60_000,
  limit: 3,
  key: (req) => {
    const p = normalisePhone(req.body?.phone);
    return p ? `otp:${p}` : `otp-ip:${ipKey(req)}`;
  },
});
const otpPerIp = limiter({ windowMs: 10 * 60_000, limit: 20, key: (req) => `otp-ipall:${ipKey(req)}` });
const verifyPerIp = limiter({ windowMs: 10 * 60_000, limit: 30, key: (req) => `verify:${ipKey(req)}` });

const phoneOf = (raw: unknown) => {
  const p = normalisePhone(raw);
  if (!p) throw bad('PHONE_INVALID', 'Not a Thai mobile number');
  return p;
};

/** Marks the phone verified and signs the player in. */
async function startSession(res: any, u: UserRow) {
  const db = getPool();
  await exec(db, 'UPDATE users SET phone_verified_at = ? WHERE id = ?', [now(), u.id]);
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

// ── POST /auth/otp ──────────────────────────────────────────────────────────────────────────
authRouter.post(
  '/auth/otp',
  otpPerIp,
  otpPerPhone,
  ah(async (req, res) => {
    const body = parse(z.object({ phone: z.string().max(30) }), req.body);
    const phone = phoneOf(body.phone);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const at = now();
    await exec(
      getPool(),
      'INSERT INTO otp_codes (phone, code_hash, expires_at, request_ip, created_at) VALUES (?, ?, ?, ?, ?)',
      [phone, await bcrypt.hash(code, OTP_BCRYPT_COST), addMinutes(at, OTP_TTL_MINUTES), (req.ip ?? '').slice(0, 45) || null, at],
    );
    await smsProvider().send(phone, `รหัส OTP Botanic Card Quest: ${code} (ใช้ได้ ${OTP_TTL_MINUTES} นาที) ห้ามบอกรหัสนี้กับผู้อื่น`);
    const c = config();
    const out: OtpResponse = { sent: true, expires_in: OTP_TTL_MINUTES * 60, resend_in: OTP_RESEND_SECONDS };
    if (testShortcuts(c)) out.dev_code = code;
    res.json(out);
  }),
);

// ── POST /auth/verify ───────────────────────────────────────────────────────────────────────
const verifyBody = z.object({
  phone: z.string().max(30),
  code: z.string().trim().regex(/^\d{6}$/),
  intent: z.enum(['login', 'register']),
});

type OtpCheck = 'ok' | 'OTP_INVALID' | 'OTP_EXPIRED' | 'OTP_TOO_MANY_ATTEMPTS';

authRouter.post(
  '/auth/verify',
  verifyPerIp,
  ah(async (req, res) => {
    const body = parse(verifyBody, req.body);
    const phone = phoneOf(body.phone);
    const at = now();

    // Only the newest code of the phone counts; a wrong try is committed even though the request fails.
    const check = await tx<OtpCheck>(async (conn) => {
      const otp = await one<{ id: number; code_hash: string; attempts: number; expires_at: Date; used_at: Date | null }>(
        conn,
        'SELECT id, code_hash, attempts, expires_at, used_at FROM otp_codes WHERE phone = ? ORDER BY id DESC LIMIT 1 FOR UPDATE',
        [phone],
      );
      if (!otp || otp.used_at) return 'OTP_INVALID';
      if (new Date(otp.expires_at).getTime() <= at.getTime()) return 'OTP_EXPIRED';
      if (otp.attempts >= OTP_MAX_ATTEMPTS) return 'OTP_TOO_MANY_ATTEMPTS';
      if (!(await bcrypt.compare(body.code, otp.code_hash))) {
        await exec(conn, 'UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?', [otp.id]);
        return otp.attempts + 1 >= OTP_MAX_ATTEMPTS ? 'OTP_TOO_MANY_ATTEMPTS' : 'OTP_INVALID';
      }
      await exec(conn, 'UPDATE otp_codes SET used_at = ? WHERE id = ?', [at, otp.id]);
      return 'ok';
    });
    if (check !== 'ok') throw bad(check);

    const db = getPool();
    const s = await settings();
    const users = await usersByPhone(db, phone);
    const max = s.max_players_per_phone;
    let out: VerifyResponse;
    if (users.length === 0) {
      setPending(res, phone);
      out = { kind: 'new', existing: 0 };
    } else if (users.length === 1 && body.intent === 'login') {
      out = { kind: 'session', player: await startSession(res, users[0]) };
    } else {
      setPending(res, phone);
      out = { kind: 'choose', players: await choices(users), can_add: users.length < max };
    }
    res.json(out);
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

