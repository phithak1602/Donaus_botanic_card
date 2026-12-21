// Staff session (bcq_staff, 8 h): login against staff_users (bcryptjs), logout, me. Every login is audited.
import { Router, type NextFunction, type Request, type Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { StaffMe } from '@bcq/shared';
import { exec, getPool, one, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { clearSession, COOKIE, requireStaff, setSession, verify, type StaffClaims } from '../../lib/auth';
import { ah, forbidden, unauthorized } from '../../lib/errors';
import { limiter, parse } from '../../lib/http';
import { now } from '../../lib/time';

export const staffRouter = Router();

interface StaffRow {
  id: number;
  display_name: string;
  login: string;
  password_hash: string;
  role: 'admin' | 'staff';
  active: number;
}

export const toStaffMe = (r: StaffRow): StaffMe => ({
  id: Number(r.id),
  username: r.login,
  display_name: r.display_name,
  role: r.role,
});

export const activeStaffById = (db: Db, id: number) =>
  one<StaffRow>(
    db,
    'SELECT id, display_name, login, password_hash, role, active FROM staff_users WHERE id = ? AND active = 1',
    [id],
  );

/**
 * requireStaff() + the account must still exist and be active (a disabled account loses access at once,
 * not after its 8-hour cookie). The role in req.staff is refreshed from the database.
 */
export function staffSession(role?: 'admin') {
  const jwtCheck = requireStaff(role);
  return [
    jwtCheck,
    ah(async (req: Request, res: Response, next: NextFunction) => {
      const row = await activeStaffById(getPool(), req.staff!.sub);
      if (!row) {
        clearSession(res, 'staff');
        throw unauthorized('NO_SESSION');
      }
      if (role === 'admin' && row.role !== 'admin') throw forbidden('ADMIN_ONLY');
      req.staff = { aud: 'staff', sub: Number(row.id), role: row.role };
      next();
    }),
  ];
}

export const isTester = (req: Request) => req.staff?.role === 'admin';

// a real bcrypt hash so an unknown login costs the same time as a wrong password
let dummyHash: string | null = null;
const dummy = () => (dummyHash ??= bcrypt.hashSync('not-a-real-password-bcq', 10));

const loginBody = z.object({ username: z.string().trim().min(1).max(60), password: z.string().min(1).max(200) });

staffRouter.post(
  '/admin/auth/login',
  limiter({ windowMs: 15 * 60_000, limit: 10 }),
  ah(async (req, res) => {
    const { username, password } = parse(loginBody, req.body);
    const db = getPool();
    const row = await one<StaffRow>(
      db,
      'SELECT id, display_name, login, password_hash, role, active FROM staff_users WHERE login = ?',
      [username],
    );
    const ok = await bcrypt.compare(password, row?.password_hash ?? dummy());
    if (!row || !ok || !Number(row.active)) {
      await audit(db, {
        actorType: 'staff',
        actorId: row ? Number(row.id) : null,
        action: 'staff_login_failed',
        target: `staff:${username}`,
        payload: { ip: req.ip, reason: !row ? 'unknown' : !ok ? 'password' : 'inactive' },
      });
      throw unauthorized('LOGIN_FAILED');
    }
    await exec(db, 'UPDATE staff_users SET last_login_at = ? WHERE id = ?', [now(), row.id]);
    await audit(db, {
      actorType: 'staff',
      actorId: Number(row.id),
      action: 'staff_login',
      target: `staff:${row.login}`,
      payload: { ip: req.ip },
    });
    setSession(res, { aud: 'staff', sub: Number(row.id), role: row.role });
    res.json(toStaffMe(row));
  }),
);

staffRouter.post(
  '/admin/auth/logout',
  ah(async (req, res) => {
    const t = req.cookies?.[COOKIE.staff];
    const c = t ? verify<StaffClaims>(t, 'staff') : null;
    if (c)
      await audit(getPool(), { actorType: 'staff', actorId: c.sub, action: 'staff_logout', target: `staff:${c.sub}` });
    clearSession(res, 'staff');
    res.json({ ok: true });
  }),
);

staffRouter.get(
  '/admin/me',
  ...staffSession(),
  ah(async (req, res) => {
    const row = await activeStaffById(getPool(), req.staff!.sub);
    if (!row) throw unauthorized('NO_SESSION');
    res.json(toStaffMe(row));
  }),
);
