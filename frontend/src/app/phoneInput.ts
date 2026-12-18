export const PHONE_DIGITS = 10;

export function phoneDigits(raw: string): string {
  let d = raw.replace(/\D/g, '');
  if ((raw.trim().startsWith('+66') || d.length > PHONE_DIGITS) && d.startsWith('66')) d = `0${d.slice(2)}`;
  return d.slice(0, PHONE_DIGITS);
}

export const isPhone = (raw: string): boolean => /^0[689]\d{8}$/.test(raw.replace(/\D/g, ''));
