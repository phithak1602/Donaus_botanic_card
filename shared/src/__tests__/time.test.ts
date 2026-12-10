import { describe, expect, it } from 'vitest';
import { parkCloseUtc, zonedDate, zonedDayStartUtc } from '../time';

describe('Bangkok time rules (DB stores UTC)', () => {
  it('"today" flips at midnight Bangkok, i.e. 17:00 UTC', () => {
    expect(zonedDate(new Date('2027-01-15T16:59:59Z'))).toBe('2027-01-15');
    expect(zonedDate(new Date('2027-01-15T17:00:00Z'))).toBe('2027-01-16');
  });
  it('park close 16:30 Bangkok = 09:30 UTC of the same day', () => {
    expect(parkCloseUtc(new Date('2027-01-15T02:00:00Z'), '16:30').toISOString()).toBe('2027-01-15T09:30:00.000Z');
  });
  it('day start', () => {
    expect(zonedDayStartUtc(new Date('2027-01-15T02:00:00Z')).toISOString()).toBe('2027-01-14T17:00:00.000Z');
  });
});
