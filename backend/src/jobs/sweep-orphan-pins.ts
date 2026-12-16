import { exec, getPool, type Db } from "../db";
import { addMinutes, now } from "../lib/time";

export const ORPHAN_PIN_HOURS = 24;

export async function sweepOrphanPins(db: Db, at: Date): Promise<number> {
  const r = await exec(
    db,
    `DELETE p FROM phone_pins p LEFT JOIN users u ON u.phone = p.phone
      WHERE u.id IS NULL AND p.updated_at < ?`,
    [addMinutes(at, -ORPHAN_PIN_HOURS * 60)],
  );
  return r.affectedRows;
}

export function sweepOrphanPinsJob(): Promise<number> {
  return sweepOrphanPins(getPool(), now());
}
