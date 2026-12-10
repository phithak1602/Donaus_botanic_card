// Every minute (07): issued redemption QRs past expires_at → expired, and tell the player's open RedeemQR page.
// Reads already treat an issued QR past expires_at as expired, so this job only tidies the stored status.
import { getPool } from '../db';
import { now } from '../lib/time';
import { notifyRedemption } from '../modules/redemptions/realtime';
import { expireDue } from '../modules/redemptions/service';

export async function expireRedemptionsJob(): Promise<number> {
  const due = await expireDue(getPool(), now());
  for (const d of due) void notifyRedemption(d.token);
  return due.length;
}
