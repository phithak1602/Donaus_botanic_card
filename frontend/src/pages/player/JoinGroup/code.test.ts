import { describe, expect, it } from 'vitest';
import { clean, codeFromQr } from './code';

describe('JoinGroup code', () => {
  it('reads the invite URL or a bare code', () => {
    expect(codeFromQr('https://quest.example/join?code=4k7q2m')).toBe('4K7Q2M');
    expect(codeFromQr('  4K7Q2M ')).toBe('4K7Q2M');
    expect(codeFromQr('https://quest.example/station/9?t=abc')).toBeNull();
    expect(codeFromQr('4K7Q2')).toBeNull();
  });
  it('cleans typed text', () => {
    expect(clean('4k-7q 2m9')).toBe('4K7Q2M');
  });
});
