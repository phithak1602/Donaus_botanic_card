// Player rows → API shapes. Deleted players (deleted_at set) are never returned.
import type { AgeGroup, Lang, Me, PlayerPrefs } from '@bcq/shared';
import { exec, json, one, q, type Db } from '../../db';
import { balance } from '../../lib/ledger';
import { maskPhone } from '../../lib/phone';
import { unauthorized } from '../../lib/errors';
import { deletePinRow } from '../auth/pin';

export interface UserRow {
  id: number;
  nickname: string;
  phone: string;
  age_group: AgeGroup;
  locale: Lang;
  prefs: unknown;
  rename_notice_at: Date | null;
  deleted_at: Date | null;
}

const COLS = 'id, nickname, phone, age_group, locale, prefs, rename_notice_at, deleted_at';

export const DELETED_NICKNAME = 'ผู้เล่นที่ลบบัญชี';

export async function getUser(db: Db, id: number): Promise<UserRow | null> {
  return one<UserRow>(db, `SELECT ${COLS} FROM users WHERE id = ? AND deleted_at IS NULL`, [id]);
}

export async function usersByPhone(db: Db, phone: string): Promise<UserRow[]> {
  return q<UserRow>(db, `SELECT ${COLS} FROM users WHERE phone = ? AND deleted_at IS NULL ORDER BY id`, [phone]);
}

export async function countByPhone(db: Db, phone: string): Promise<number> {
  const r = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM users WHERE phone = ? AND deleted_at IS NULL', [
    phone,
  ]);
  return Number(r?.n ?? 0);
}

export function prefsOf(u: Pick<UserRow, 'prefs'>): PlayerPrefs {
  const p = json<PlayerPrefs | null>(u.prefs, null);
  return p && typeof p === 'object' ? p : {};
}

export async function phoneHasPin(db: Db, phone: string): Promise<boolean> {
  const r = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM phone_pins WHERE phone = ?', [phone]);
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
    rename_notice: u.rename_notice_at != null,
  };
}

/** The signed-in player's row (after requirePlayer); 401 NO_SESSION when the account was deleted. */
export async function sessionUser(db: Db, playerId: number | undefined): Promise<UserRow> {
  const u = playerId ? await getUser(db, playerId) : null;
  if (!u) throw unauthorized('NO_SESSION');
  return u;
}

export async function erasePlayers(conn: Db, players: Pick<UserRow, 'id' | 'phone'>[], at: Date): Promise<void> {
  if (!players.length) return;
  const ids = players.map((p) => Number(p.id));
  await exec(
    conn,
    `UPDATE users SET nickname = ?, nickname_status = 'ok', phone = '', phone_verified_at = NULL, prefs = NULL,
            rename_notice_at = NULL, deleted_at = ?
      WHERE id IN (?)`,
    [DELETED_NICKNAME, at, ids],
  );
  await exec(conn, 'UPDATE leaderboard_entries SET display_name = ? WHERE user_id IN (?)', [DELETED_NICKNAME, ids]);
  await exec(conn, 'DELETE FROM run_reviews WHERE user_id IN (?)', [ids]);
  await exec(conn, "DELETE FROM name_reports WHERE reported_user IN (?) AND status = 'pending'", [ids]);
  const phones = [...new Set(players.map((p) => p.phone).filter(Boolean))];
  if (!phones.length) return;
  const used = await q<{ phone: string }>(
    conn,
    'SELECT DISTINCT phone FROM users WHERE phone IN (?) AND deleted_at IS NULL',
    [phones],
  );
  const free = phones.filter((phone) => !used.some((u) => u.phone === phone));
  if (!free.length) return;
  await exec(conn, 'DELETE FROM otp_codes WHERE phone IN (?)', [free]);
  for (const phone of free) await deletePinRow(conn, phone);
}
