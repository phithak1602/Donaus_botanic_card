// Group join code helpers (JoinGroup).
export const CODE_LEN = 6;
/** typed text → code: upper case, letters and digits only, 6 at most */
export const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);

/** Invite QR text → code: the invite URL (?code=) or a bare 6-character code. */
export function codeFromQr(text: string): string | null {
  const s = text.trim();
  try {
    const u = new URL(s);
    const c = u.searchParams.get('code');
    if (c && /^[A-Za-z0-9]{6}$/.test(c)) return c.toUpperCase();
    return null;
  } catch {
    /* not a URL */
  }
  return /^[A-Za-z0-9]{6}$/.test(s) ? s.toUpperCase() : null;
}
