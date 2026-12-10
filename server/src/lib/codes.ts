import { randomInt } from 'node:crypto';

/** No 0/O, 1/I/L: easy to read aloud and type from a printed sheet. */
export const UNAMBIGUOUS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

export function randomCode(len: number, alphabet = UNAMBIGUOUS): string {
  let s = '';
  for (let i = 0; i < len; i++) s += alphabet[randomInt(alphabet.length)];
  return s;
}

/** MySQL/MariaDB duplicate-key error (retry with a new random code). */
export const isDuplicateKey = (e: unknown) => (e as any)?.code === 'ER_DUP_ENTRY' || (e as any)?.errno === 1062;
