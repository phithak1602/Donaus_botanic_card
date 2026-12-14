// Emergency rotation: new random qr_secret for every station (or one), so all printed codes stop working
// (today's and any printed in advance for tomorrow). Reprint afterwards from AdminQRPrint.
// The everyday change at 00:00 needs no rotation: the signed date in the code changes by itself (checkins/qr.ts).
//   npm run rotate-qr -w backend   ·   node dist/server.js --rotate-qr
import { getPool } from '../db';
import { audit } from '../lib/audit';
import { rotateSecrets } from '../modules/checkins/qr';

export async function rotateQrNow(stationId?: number) {
  const db = getPool();
  const ids = await rotateSecrets(db, stationId ? [stationId] : undefined);
  await audit(db, { actorType: 'system', action: 'qr_rotate', target: stationId ? `station:${stationId}` : 'stations:all', payload: { stations: ids } });
  console.log(`rotated QR secrets for ${ids.length} station(s)`);
  return ids.length;
}
