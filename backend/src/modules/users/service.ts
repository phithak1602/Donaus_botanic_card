// Player rows → API shapes. Deleted players (deleted_at set) are never returned.
import type { AgeGroup, Lang, Me, PlayerPrefs } from '@bcq/shared';
import { json, one, q, type Db } from '../../db';
import { balance } from '../../lib/ledger';
import { maskPhone } from '../../lib/phone';
import { unauthorized } from '../../lib/errors';

export interface UserRow {
  id: number;
  nickname: string;
  phone: string;
  age_group: AgeGroup;
  locale: Lang;
  prefs: unknown;
  deleted_at: Date | null;
}

const COLS = 'id, nickname, phone, age_group, locale, prefs, deleted_at';

export async function getUser(db: Db, id: number): Promise<UserRow | null> {
  return one<UserRow>(db, `SELECT ${COLS} FROM users WHERE id = ? AND deleted_at IS NULL`, [id]);
}

export async function usersByPhone(db: Db, phone: string): Promise<UserRow[]> {
  return q<UserRow>(db, `SELECT ${COLS} FROM users WHERE phone = ? AND deleted_at IS NULL ORDER BY id`, [phone]);
}

export async function countByPhone(db: Db, phone: string): Promise<number> {
  const r = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM users WHERE phone = ? AND deleted_at IS NULL', [phone]);
  return Number(r?.n ?? 0);
}

export function prefsOf(u: Pick<UserRow, 'prefs'>): PlayerPrefs {
  const p = json<PlayerPrefs | null>(u.prefs, null);
  return p && typeof p === 'object' ? p : {};
}

export async function phoneHasPin(db: Db, phone: string): Promise<boolean> {
  const r = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM phone_pins WHERE phone = ? AND pin_hash IS NOT NULL', [phone]);
  return Number(r?.n ?? 0) > 0;
}

export async function toMe(db: Db, u: UserRow): Promise<Me> {
  return {
    id: Number(u.id),
    nickname: u.nickname,
    age_group: u.age_group,
    locale: u.locale,
    prefs: prefsOf(u),
    phone_masked: maskPhone(u.phone),
    gp_balance: await balance(db, Number(u.id)),
    has_pin: await phoneHasPin(db, u.phone),
  };
}

/** The signed-in player's row (after requirePlayer); 401 NO_SESSION when the account was deleted. */
export async function sessionUser(db: Db, playerId: number | undefined): Promise<UserRow> {
  const u = playerId ? await getUser(db, playerId) : null;
  if (!u) throw unauthorized('NO_SESSION');
  return u;
}
