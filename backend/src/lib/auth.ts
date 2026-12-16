// JWT in httpOnly cookies, one per audience: bcq_player (24 h, then sign in again), bcq_shop (12 h), bcq_staff (8 h).
import type { NextFunction, Request, Response, CookieOptions } from 'express';
import { createHmac } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { forbidden, unauthorized } from './errors';

export type Audience = 'player' | 'shop' | 'staff' | 'pending' | 'handoff' | 'transfer';

/** how long a hand-off code works: long enough to read the iOS hint and add the app, short for a code in a URL */
export const HANDOFF_TTL_SECONDS = 2 * 3600;
export const TRANSFER_TTL_SECONDS = 5 * 60;

export const COOKIE = { player: 'bcq_player', shop: 'bcq_shop', staff: 'bcq_staff' } as const;
const TTL_SECONDS = { player: 24 * 3600, shop: 12 * 3600, staff: 8 * 3600, pending: 10 * 60, handoff: HANDOFF_TTL_SECONDS, transfer: TRANSFER_TTL_SECONDS } as const;

export interface PlayerClaims {
  aud: 'player';
  sub: number;
}
export interface ShopClaims {
  aud: 'shop';
  sub: number;
  shop: number;
  /** passwordStamp() of the account's password at sign-in: a new password ends older sessions */
  pw?: string;
}
export interface StaffClaims {
  aud: 'staff';
  sub: number;
  role: 'admin' | 'staff';
}
/** Sign-in hand-off to the home-screen app (iOS keeps its cookies apart from Safari): in the manifest's start_url. */
export interface HandoffClaims {
  aud: 'handoff';
  sub: number;
  jti: string;
  exp?: number;
}
export interface TransferClaims {
  aud: 'transfer';
  sub: number;
  jti: string;
  exp?: number;
}
/** Short token after the PIN: lets the phone owner pick or create a player without the PIN again (10 min). */
export interface PendingClaims {
  aud: 'pending';
  phone: string;
  /** set by a staff temp code: only POST /auth/pin/set accepts it */
  set_pin?: true;
}

type Claims = PlayerClaims | ShopClaims | StaffClaims | PendingClaims | HandoffClaims | TransferClaims;

export function sign(c: Claims): string {
  const { aud, ...rest } = c as any;
  const payload = { ...rest, sub: String((c as any).sub ?? (c as any).phone ?? '') };
  return jwt.sign(payload, config().JWT_SECRET, { audience: aud, expiresIn: TTL_SECONDS[aud as Audience], algorithm: 'HS256' });
}

/** Short keyed fingerprint of a password hash (bcrypt salts differ, so every reset changes it); kept in a session
 *  so the session ends when the password is reset. Never the hash itself. */
export const passwordStamp = (passwordHash: string) => createHmac('sha256', config().JWT_SECRET).update(passwordHash).digest('base64url').slice(0, 16);

export function verify<T extends Claims>(token: string, aud: Audience): T | null {
  try {
    const p = jwt.verify(token, config().JWT_SECRET, { audience: aud, algorithms: ['HS256'], maxAge: TTL_SECONDS[aud] }) as any;
    if (aud === 'pending') return (p.set_pin ? { aud, phone: p.phone, set_pin: true } : { aud, phone: p.phone }) as T;
    return { ...p, aud, sub: Number(p.sub) } as T;
  } catch {
    return null;
  }
}

export function cookieOptions(aud: Exclude<Audience, 'pending' | 'handoff' | 'transfer'>): CookieOptions {
  const c = config();
  return {
    httpOnly: true,
    secure: c.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
    maxAge: TTL_SECONDS[aud] * 1000,
    domain: c.COOKIE_DOMAIN || undefined,
  };
}

export function setSession(res: Response, claims: PlayerClaims | ShopClaims | StaffClaims) {
  res.cookie(COOKIE[claims.aud], sign(claims), cookieOptions(claims.aud));
}

export function clearSession(res: Response, aud: Exclude<Audience, 'pending' | 'handoff' | 'transfer'>) {
  const { maxAge: _m, ...opts } = cookieOptions(aud);
  res.clearCookie(COOKIE[aud], opts);
}

declare module 'express-serve-static-core' {
  interface Request {
    player?: PlayerClaims;
    shop?: ShopClaims;
    staff?: StaffClaims;
  }
}

export function readPlayer(req: Request): PlayerClaims | null {
  const t = req.cookies?.[COOKIE.player];
  return t ? verify<PlayerClaims>(t, 'player') : null;
}

export function requirePlayer(req: Request, _res: Response, next: NextFunction) {
  const p = readPlayer(req);
  if (!p) return next(unauthorized('NO_SESSION'));
  req.player = p;
  next();
}

export function optionalPlayer(req: Request, _res: Response, next: NextFunction) {
  const p = readPlayer(req);
  if (p) req.player = p;
  next();
}

export function requireShop(req: Request, _res: Response, next: NextFunction) {
  const t = req.cookies?.[COOKIE.shop];
  const c = t ? verify<ShopClaims>(t, 'shop') : null;
  if (!c) return next(unauthorized('NO_SESSION'));
  req.shop = c;
  next();
}

export function requireStaff(role?: 'admin') {
  return (req: Request, _res: Response, next: NextFunction) => {
    const t = req.cookies?.[COOKIE.staff];
    const c = t ? verify<StaffClaims>(t, 'staff') : null;
    if (!c) return next(unauthorized('NO_SESSION'));
    if (role === 'admin' && c.role !== 'admin') return next(forbidden('ADMIN_ONLY'));
    req.staff = c;
    next();
  };
}

/** ADMIN_ALLOWED_IPS (comma list of IPs or IPv4 CIDRs). Empty = no limit. */
export function ipAllowed(ip: string, allowed: string[]): boolean {
  if (!allowed.length) return true;
  const clean = ip.replace(/^::ffff:/, '');
  return allowed.some((rule) => {
    if (!rule.includes('/')) return rule === clean || rule === ip;
    const [base, bitsS] = rule.split('/');
    const bits = Number(bitsS);
    const toInt = (a: string) => a.split('.').reduce((n, x) => (n << 8) + Number(x), 0) >>> 0;
    if (!/^\d+\.\d+\.\d+\.\d+$/.test(clean) || !/^\d+\.\d+\.\d+\.\d+$/.test(base)) return false;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (toInt(clean) & mask) === (toInt(base) & mask);
  });
}

export function adminIpGuard(req: Request, _res: Response, next: NextFunction) {
  if (ipAllowed(req.ip ?? '', config().ADMIN_ALLOWED_IPS)) return next();
  next(forbidden('IP_NOT_ALLOWED'));
}

// ── pending (after PIN) ─────────────────────────────────────────────────────────────────────
/** 10-minute cookie set by /auth/pin/*: lets the phone owner pick or add a player without typing the PIN again. */
export const PENDING_COOKIE = 'bcq_pending';

declare module 'express-serve-static-core' {
  interface Request {
    pending?: PendingClaims;
  }
}

function pendingCookieOptions(): CookieOptions {
  const c = config();
  return { httpOnly: true, secure: c.COOKIE_SECURE, sameSite: 'lax', path: '/', maxAge: TTL_SECONDS.pending * 1000, domain: c.COOKIE_DOMAIN || undefined };
}

export function setPending(res: Response, phone: string, opts: { setPin?: boolean } = {}) {
  const claims: PendingClaims = opts.setPin ? { aud: 'pending', phone, set_pin: true } : { aud: 'pending', phone };
  res.cookie(PENDING_COOKIE, sign(claims), pendingCookieOptions());
}

export function clearPending(res: Response) {
  const { maxAge: _m, ...opts } = pendingCookieOptions();
  res.clearCookie(PENDING_COOKIE, opts);
}

export function readPending(req: Request): PendingClaims | null {
  const t = req.cookies?.[PENDING_COOKIE];
  const c = t ? verify<PendingClaims>(t, 'pending') : null;
  return c && c.phone ? c : null;
}

/** 401 NO_PENDING when the PIN step was not done (or its 10 minutes ran out, or it came from a temp code). */
export function requirePending(req: Request, _res: Response, next: NextFunction) {
  const p = readPending(req);
  if (!p || p.set_pin) return next(unauthorized('NO_PENDING'));
  req.pending = p;
  next();
}

/** 401 NO_PENDING unless the pending cookie came from a staff temp code. */
export function requireSetPinPending(req: Request, _res: Response, next: NextFunction) {
  const p = readPending(req);
  if (!p || !p.set_pin) return next(unauthorized('NO_PENDING'));
  req.pending = p;
  next();
}
