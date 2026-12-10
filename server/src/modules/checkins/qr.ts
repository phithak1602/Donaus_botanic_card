// Station QR: HMAC-SHA256(stations.qr_secret, "S<id>"), first 16 base64url chars. Fixed (owner, 2026-12-08: the codes
// are printed once and stuck at the stations): it changes only when qr_secret does, on a rotation (admin button
// "เปลี่ยนรหัส QR" / --rotate-qr), after which that station's sign has to be printed again.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { formatStationQr, stationQrPayload } from '@bcq/shared';
import { exec, q, type Db } from '../../db';

export function qrSignature(secret: string, stationId: number): string {
  return createHmac('sha256', secret).update(stationQrPayload(stationId)).digest('base64url').slice(0, 16);
}

export function stationQrText(secret: string, stationId: number): string {
  return formatStationQr(stationId, qrSignature(secret, stationId));
}

export function verifyQrSignature(secret: string, stationId: number, sig: string): boolean {
  const want = Buffer.from(qrSignature(secret, stationId));
  const got = Buffer.from(sig ?? '');
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Calendar arithmetic on YYYY-MM-DD. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export const newQrSecret = () => randomBytes(32).toString('hex');

/** New random qr_secret for the given stations (all when omitted). Every printed code of these stations stops working. */
export async function rotateSecrets(db: Db, stationIds?: number[]): Promise<number[]> {
  const rows = await q<{ id: number }>(
    db,
    stationIds?.length ? 'SELECT id FROM stations WHERE id IN (?) ORDER BY id' : 'SELECT id FROM stations ORDER BY id',
    stationIds?.length ? [stationIds] : [],
  );
  for (const r of rows) await exec(db, 'UPDATE stations SET qr_secret = ? WHERE id = ?', [newQrSecret(), r.id]);
  return rows.map((r) => Number(r.id));
}
