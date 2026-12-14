// What the shop scanned or typed → the code for GET /shop/redemptions/:token.
// The player's RedeemQR encodes the 43-character token as is; a URL that carries it (…/<token> or ?token=) also
// works, and staff can type the 8-character short code (XXXX-XXXX; dashes, spaces and case do not matter —
// the server also reads I/L as 1 and O as 0).

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function redeemCodeFrom(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  if (TOKEN.test(t)) return t;
  if (/^https?:\/\//i.test(t)) {
    try {
      const u = new URL(t);
      const q = u.searchParams.get('token');
      if (q && TOKEN.test(q)) return q;
      const seg = u.pathname.split('/').filter(Boolean).pop();
      if (seg && TOKEN.test(seg)) return seg;
    } catch {
      /* not a URL */
    }
    return null;
  }
  const c = t.replace(/[\s-]/g, '').toUpperCase();
  return /^[0-9A-Z]{8}$/.test(c) ? c : null;
}
