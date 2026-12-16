import { randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { exec, one, type Db } from "../../db";
import { AppError, bad } from "../../lib/errors";
import { addMinutes } from "../../lib/time";

export const PIN_LENGTH = 6;
export const PIN_RE = /^\d{6}$/;
export const PIN_IP_LIMIT = 5;
export const PIN_IP_WINDOW_MINUTES = 15;
export const PIN_LOCK_PER_PHONE = 20;
export const PIN_LOCK_WINDOW_MINUTES = 60;
export const PIN_LOCK_MINUTES = 60;
export const TEMP_CODE_TTL_MINUTES = 15;
const PIN_BCRYPT_COST = 10;
const TEMP_BCRYPT_COST = 8;
const IP_LOCK_MAX_KEYS = 10_000;

export function isWeakPin(pin: string): boolean {
  const d = pin.split("").map(Number);
  if (d.every((x) => x === d[0])) return true;
  const steps = d.slice(1).map((x, i) => x - d[i]);
  return steps.every((s) => s === 1) || steps.every((s) => s === -1);
}

export function assertStrongPin(pin: string): void {
  if (!PIN_RE.test(pin) || isWeakPin(pin)) throw bad("PIN_WEAK", "PIN is too easy to guess");
}

interface IpEntry {
  count: number;
  first: number;
  until: number;
}

const ipEntries = new Map<string, IpEntry>();
const ipKeyOf = (phone: string, ip: string) => `${phone}|${ip}`;

export const ipLock = {
  lockedUntil(phone: string, ip: string, at: Date): Date | null {
    const e = ipEntries.get(ipKeyOf(phone, ip));
    return e && e.until > at.getTime() ? new Date(e.until) : null;
  },
  fail(phone: string, ip: string, at: Date): void {
    const key = ipKeyOf(phone, ip);
    const t = at.getTime();
    let e = ipEntries.get(key);
    const stale = e && (e.until ? e.until <= t : t - e.first > PIN_IP_WINDOW_MINUTES * 60_000);
    if (!e || stale) {
      e = { count: 0, first: t, until: 0 };
      ipEntries.delete(key);
      if (ipEntries.size >= IP_LOCK_MAX_KEYS) {
        const oldest = ipEntries.keys().next().value;
        if (oldest !== undefined) ipEntries.delete(oldest);
      }
      ipEntries.set(key, e);
    }
    e.count += 1;
    if (e.count >= PIN_IP_LIMIT) e.until = t + PIN_IP_WINDOW_MINUTES * 60_000;
  },
  ok(phone: string, ip: string): void {
    ipEntries.delete(ipKeyOf(phone, ip));
  },
  clearPhone(phone: string): void {
    for (const key of [...ipEntries.keys()]) if (key.startsWith(`${phone}|`)) ipEntries.delete(key);
  },
  clear(): void {
    ipEntries.clear();
  },
};

export interface PinRow {
  phone: string;
  pin_hash: string | null;
  failed_attempts: number;
  first_failed_at: Date | null;
  locked_until: Date | null;
  temp_code_hash: string | null;
  temp_expires_at: Date | null;
}

const PIN_COLUMNS = "phone, pin_hash, failed_attempts, first_failed_at, locked_until, temp_code_hash, temp_expires_at";

export function getPinRow(db: Db, phone: string, forUpdate = false): Promise<PinRow | null> {
  return one<PinRow>(db, `SELECT ${PIN_COLUMNS} FROM phone_pins WHERE phone = ?${forUpdate ? " FOR UPDATE" : ""}`, [phone]);
}

export const tempCodeLive = (row: PinRow | null, at: Date): boolean =>
  !!row?.temp_code_hash && !!row.temp_expires_at && new Date(row.temp_expires_at).getTime() > at.getTime();

export type PinCheck =
  | { result: "ok" | "temp" | "PIN_INVALID" | "PIN_NOT_SET" }
  | { result: "PIN_LOCKED"; locked_until: Date };

export function throwPinFailure(c: PinCheck): never {
  if (c.result === "PIN_LOCKED") throw new AppError("PIN_LOCKED", 423, "Too many wrong PINs", { locked_until: c.locked_until.toISOString() });
  throw bad(c.result === "ok" || c.result === "temp" ? "PIN_INVALID" : c.result);
}

async function recordFailure(db: Db, row: PinRow | null, phone: string, ip: string, at: Date): Promise<PinCheck> {
  ipLock.fail(phone, ip, at);
  if (row) {
    const windowStart = row.first_failed_at ? new Date(row.first_failed_at).getTime() : 0;
    const fresh = !row.first_failed_at || at.getTime() - windowStart > PIN_LOCK_WINDOW_MINUTES * 60_000;
    const count = fresh ? 1 : row.failed_attempts + 1;
    if (count >= PIN_LOCK_PER_PHONE) {
      const until = addMinutes(at, PIN_LOCK_MINUTES);
      await exec(db, "UPDATE phone_pins SET failed_attempts = 0, first_failed_at = NULL, locked_until = ?, updated_at = ? WHERE phone = ?", [until, at, phone]);
      return { result: "PIN_LOCKED", locked_until: until };
    }
    await exec(db, "UPDATE phone_pins SET failed_attempts = ?, first_failed_at = ?, updated_at = ? WHERE phone = ?", [
      count,
      fresh ? at : row.first_failed_at,
      at,
      phone,
    ]);
  }
  const ipUntil = ipLock.lockedUntil(phone, ip, at);
  return ipUntil ? { result: "PIN_LOCKED", locked_until: ipUntil } : { result: "PIN_INVALID" };
}

export async function checkPin(db: Db, phone: string, pin: string, at: Date, ip: string, hasUsers: boolean): Promise<PinCheck> {
  const ipUntil = ipLock.lockedUntil(phone, ip, at);
  if (ipUntil) return { result: "PIN_LOCKED", locked_until: ipUntil };
  const row = await getPinRow(db, phone, true);
  if (row?.locked_until && new Date(row.locked_until).getTime() > at.getTime()) {
    return { result: "PIN_LOCKED", locked_until: new Date(row.locked_until) };
  }
  const live = tempCodeLive(row, at);
  if (!row?.pin_hash && !live && hasUsers) return { result: "PIN_NOT_SET" };
  if (row?.pin_hash && (await bcrypt.compare(pin, row.pin_hash))) {
    await clearFailures(db, phone, at);
    ipLock.ok(phone, ip);
    return { result: "ok" };
  }
  if (live && row?.temp_code_hash && (await bcrypt.compare(pin, row.temp_code_hash))) {
    await clearFailures(db, phone, at);
    ipLock.ok(phone, ip);
    return { result: "temp" };
  }
  return recordFailure(db, row, phone, ip, at);
}

async function clearFailures(db: Db, phone: string, at: Date): Promise<void> {
  await exec(db, "UPDATE phone_pins SET failed_attempts = 0, first_failed_at = NULL, locked_until = NULL, updated_at = ? WHERE phone = ?", [at, phone]);
}

export async function setPinHash(db: Db, phone: string, pin: string, at: Date): Promise<void> {
  const hash = await bcrypt.hash(pin, PIN_BCRYPT_COST);
  await exec(
    db,
    `INSERT INTO phone_pins (phone, pin_hash, failed_attempts, first_failed_at, locked_until, temp_code_hash, temp_expires_at, updated_at)
     VALUES (?, ?, 0, NULL, NULL, NULL, NULL, ?)
     ON DUPLICATE KEY UPDATE pin_hash = VALUES(pin_hash), failed_attempts = 0, first_failed_at = NULL, locked_until = NULL,
       temp_code_hash = NULL, temp_expires_at = NULL, updated_at = VALUES(updated_at)`,
    [phone, hash, at],
  );
}

export async function issueTempCode(db: Db, phone: string, at: Date): Promise<{ code: string; expires_at: Date }> {
  const code = String(randomInt(0, 1_000_000)).padStart(PIN_LENGTH, "0");
  const expires_at = addMinutes(at, TEMP_CODE_TTL_MINUTES);
  const hash = await bcrypt.hash(code, TEMP_BCRYPT_COST);
  await exec(
    db,
    `INSERT INTO phone_pins (phone, pin_hash, failed_attempts, first_failed_at, locked_until, temp_code_hash, temp_expires_at, updated_at)
     VALUES (?, NULL, 0, NULL, NULL, ?, ?, ?)
     ON DUPLICATE KEY UPDATE pin_hash = NULL, failed_attempts = 0, first_failed_at = NULL, locked_until = NULL,
       temp_code_hash = VALUES(temp_code_hash), temp_expires_at = VALUES(temp_expires_at), updated_at = VALUES(updated_at)`,
    [phone, hash, expires_at, at],
  );
  ipLock.clearPhone(phone);
  return { code, expires_at };
}

export async function deletePinRow(db: Db, phone: string): Promise<void> {
  await exec(db, "DELETE FROM phone_pins WHERE phone = ?", [phone]);
  ipLock.clearPhone(phone);
}
