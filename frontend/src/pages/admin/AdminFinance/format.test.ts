import { describe, expect, it } from 'vitest';
import { bkkDateTime, money } from './format';

describe('finance formatters', () => {
  it('shows a Buddhist-era date with the Bangkok time', () => {
    expect(bkkDateTime('2026-11-02T07:35:00Z')).toBe('2 พ.ย. 2569 14:35');
  });

  it('rolls over to the Bangkok day after 17:00 UTC', () => {
    expect(bkkDateTime('2026-12-31T17:05:00Z')).toBe('1 ม.ค. 2570 00:05');
  });

  it('writes money with two decimals and a thousands comma', () => {
    expect(money(1250)).toBe('1,250.00');
    expect(money(35.7)).toBe('35.70');
    expect(money(null)).toBe('–');
  });
});
