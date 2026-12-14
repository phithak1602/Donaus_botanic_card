// Thai mobile numbers: stored as 10 digits starting 06/08/09 (e.g. 0812345678).

/** 0812345678 · 081-234-5678 · +66812345678 · 66 81 234 5678 → "0812345678"; anything else → null. */
export function normalisePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let d = raw.trim().replace(/[\s\-().]/g, '');
  if (d.startsWith('+66')) d = '0' + d.slice(3);
  else if (/^66\d{9}$/.test(d)) d = '0' + d.slice(2);
  return /^0[689]\d{8}$/.test(d) ? d : null;
}

/** "0812345678" → "08x-xxx-5678" */
export function maskPhone(phone: string): string {
  if (!phone || phone.length < 6) return '';
  return `${phone.slice(0, 2)}x-xxx-${phone.slice(-4)}`;
}

/** "0812345678" → "+66812345678" (for SMS gateways) */
export function toE164(phone: string): string {
  return '+66' + phone.slice(1);
}
