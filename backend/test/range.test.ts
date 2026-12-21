import { afterEach, describe, expect, it } from 'vitest';
import { AppError } from '../src/lib/errors';
import { parseRange } from '../src/lib/range';
import { resetClock, setBangkokTime } from './helpers';

afterEach(() => resetClock());

const LIMIT = { maxDays: 400 };

function refused(query: unknown, maxDays = 400): string {
  try {
    parseRange(query, { maxDays });
  } catch (err) {
    if (err instanceof AppError && err.status === 400) return err.code;
    throw err;
  }
  return 'accepted';
}

describe('parseRange (Bangkok days)', () => {
  it('means the last 7 days ending today when no date is given', () => {
    setBangkokTime('10:00', '2026-12-21');
    expect(parseRange({}, LIMIT)).toEqual({
      from: '2026-12-15',
      to: '2026-12-21',
      start: new Date('2026-12-14T17:00:00.000Z'),
      end: new Date('2026-12-21T17:00:00.000Z'),
    });
  });

  it('takes today from the Bangkok clock, not from UTC', () => {
    setBangkokTime('00:30', '2026-12-21');
    expect(parseRange({}, LIMIT).to).toBe('2026-12-21');
  });

  it('ends one day range at the next midnight, which is not part of it', () => {
    const r = parseRange({ from: '2026-12-31', to: '2026-12-31' }, LIMIT);
    expect(r.start.toISOString()).toBe('2026-12-30T17:00:00.000Z');
    expect(r.end.toISOString()).toBe('2026-12-31T17:00:00.000Z');
  });

  it('accepts exactly the longest range and refuses one day more', () => {
    expect(refused({ from: '2026-01-01', to: '2026-01-10' }, 10)).toBe('accepted');
    expect(refused({ from: '2026-01-01', to: '2026-01-11' }, 10)).toBe('RANGE_TOO_LONG');
    expect(refused({ from: '2026-01-01', to: '2027-02-04' })).toBe('accepted');
    expect(refused({ from: '2026-01-01', to: '2027-02-05' })).toBe('RANGE_TOO_LONG');
  });

  it('refuses a range that ends before it starts, half a range and dates that do not exist', () => {
    for (const query of [
      { from: '2026-12-21', to: '2026-12-20' },
      { from: '2026-12-21' },
      { to: '2026-12-21' },
      { from: '2026-02-30', to: '2026-03-01' },
      { from: '21/12/2026', to: '22/12/2026' },
      { from: ['2026-12-01', '2026-12-02'], to: '2026-12-03' },
      { from: '', to: '' },
    ]) {
      expect(refused(query)).toBe('RANGE_INVALID');
    }
  });
});
