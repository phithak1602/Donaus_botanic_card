// Station QR = HMAC(qr_secret, station_id), fixed: printed once and stuck at the station for good (owner, 2026-12-08:
// "the QR codes go up in the park for real"; before, the code carried the Bangkok date and changed every day).
// A new qr_secret (admin "เปลี่ยนรหัส QR" / --rotate-qr) voids a station's code. GPS is never used to verify a check-in.
// The HMAC itself runs on the server (node:crypto); this file holds the payload format so both sides agree.

export const QR_PREFIX = 'BCQ';

/** Payload signed for a station: "S<id>". */
export function stationQrPayload(stationId: number): string {
  return `S${stationId}`;
}

/** Text printed in the QR: BCQ:S:<id>:<sig>  (sig = first 16 base64url chars of the HMAC). */
export function formatStationQr(stationId: number, sig: string): string {
  return `${QR_PREFIX}:S:${stationId}:${sig}`;
}

/** Text in a plant-sign QR (signs are fixed, not rotated): BCQ:P:<plantId>. */
export function formatSignQr(plantId: number): string {
  return `${QR_PREFIX}:P:${plantId}`;
}

export type ParsedQr =
  | { kind: 'station'; stationId: number; sig: string }
  | { kind: 'sign'; plantId: number }
  | { kind: 'invalid' };

/** Accepts the raw QR text or a URL whose last path part / ?q= is the code (so a phone camera link works). */
export function parseQr(input: string): ParsedQr {
  let s = (input ?? '').trim();
  try {
    if (/^https?:\/\//i.test(s)) {
      const u = new URL(s);
      s = u.searchParams.get('q') ?? decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() ?? '');
    }
  } catch {
    return { kind: 'invalid' };
  }
  const parts = s.split(':');
  if (parts[0]?.toUpperCase() !== QR_PREFIX) return { kind: 'invalid' };
  // BCQ:S:<id>:<sig>; the old daily codes (BCQ:S:<id>:<YYYYMMDD>:<sig>) are no longer valid
  if (parts[1]?.toUpperCase() === 'S' && parts.length === 4) {
    const id = Number(parts[2]);
    if (!Number.isInteger(id) || !parts[3]) return { kind: 'invalid' };
    return { kind: 'station', stationId: id, sig: parts[3] };
  }
  if (parts[1]?.toUpperCase() === 'P' && parts.length === 3) {
    const id = Number(parts[2]);
    if (!Number.isInteger(id)) return { kind: 'invalid' };
    return { kind: 'sign', plantId: id };
  }
  return { kind: 'invalid' };
}

/** Plays left today at a station (limit from settings.replays_per_day). */
export const playsLeft = (playedToday: number, perDay: number) => Math.max(0, perDay - playedToday);

/** Card serial, e.g. BCQ27-07-000123 (year-slot-sequence). */
export function cardSerial(year: number, slot: string, seq: number): string {
  return `BCQ${String(year % 100).padStart(2, '0')}-${slot}-${String(seq).padStart(6, '0')}`;
}

/** Slot part of the serial from a card number: No.07/10 → 07, E1/03 → E1, K3/09 → K3. */
export function serialSlot(cardNo: string): string {
  const m = /^No\.(\d+)/i.exec(cardNo);
  if (m) return m[1].padStart(2, '0');
  return cardNo.split('/')[0].toUpperCase();
}
