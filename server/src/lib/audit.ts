// audit_log writer: staff changes (08), logins, system jobs and a few player actions (sign scans).
import { exec, type Db } from '../db';
import { now } from './time';

export type AuditActor = 'staff' | 'shop_staff' | 'player' | 'system';

export interface AuditEntry {
  actorType: AuditActor;
  actorId?: number | null;
  action: string;
  target?: string | null;
  payload?: unknown;
}

/** Pass the transaction's connection when the audited change runs in one, so both commit together. */
export async function audit(db: Db, e: AuditEntry): Promise<void> {
  await exec(db, 'INSERT INTO audit_log (actor_type, actor_id, action, target, payload, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
    e.actorType,
    e.actorId ?? null,
    e.action.slice(0, 60),
    e.target == null ? null : String(e.target).slice(0, 120),
    e.payload === undefined ? null : JSON.stringify(e.payload),
    now(),
  ]);
}
