import { describe, expect, it } from 'vitest';
import { isPhone, phoneDigits } from './phoneInput';

describe('phoneDigits', () => {
  it('keeps at most 10 digits', () => {
    expect(phoneDigits('09777777777')).toBe('0977777777');
    expect(phoneDigits('081234567890123')).toBe('0812345678');
  });

  it('drops spaces, dashes and other characters', () => {
    expect(phoneDigits('081-234-5678')).toBe('0812345678');
    expect(phoneDigits(' 081 234 5678 ')).toBe('0812345678');
    expect(phoneDigits('08a1b2')).toBe('0812');
  });

  it('turns a +66 or 66 number into the 0 form', () => {
    expect(phoneDigits('+66812345678')).toBe('0812345678');
    expect(phoneDigits('+66 81 234 5678')).toBe('0812345678');
    expect(phoneDigits('66812345678')).toBe('0812345678');
  });

  it('leaves a number still being typed alone', () => {
    expect(phoneDigits('')).toBe('');
    expect(phoneDigits('0')).toBe('0');
    expect(phoneDigits('6')).toBe('6');
    expect(phoneDigits('66')).toBe('66');
  });
});

describe('isPhone', () => {
  it('accepts a 10-digit Thai mobile number, as the server does', () => {
    expect(isPhone('0812345678')).toBe(true);
    expect(isPhone('0612345678')).toBe(true);
    expect(isPhone('0912345678')).toBe(true);
  });

  it('rejects 9 or 11 digits and numbers that are not mobile', () => {
    expect(isPhone('081234567')).toBe(false);
    expect(isPhone('08123456789')).toBe(false);
    expect(isPhone('0212345678')).toBe(false);
    expect(isPhone('')).toBe(false);
  });
});
