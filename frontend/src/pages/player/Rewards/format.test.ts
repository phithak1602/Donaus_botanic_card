import { describe, expect, it } from 'vitest';
import { bkkLongDate, countdown, defaultGp, discountBounds, loc, shortCodeLabel, snapGp, whenParts } from './format';

const rules = { min_gp: 500, step_gp: 100 };
const rec = (gp: number, kind: 'discount' | 'item' = 'discount') => ({
  token: 't',
  short_code: 'T',
  kind,
  status: 'redeemed' as const,
  gp,
  baht: null,
  reward: null,
  shop: null,
  created_at: '2026-12-06T07:32:00.000Z',
  redeemed_at: null,
});

describe('discount stepper', () => {
  it('uses the server choices for the top and the rules for min/step', () => {
    expect(discountBounds({ options: [500, 1000, 1400, 1900], rules })).toEqual({ min: 500, step: 100, max: 1900 });
    expect(discountBounds({ options: [], rules }).max).toBe(0);
  });
  it('snaps into range on the step grid', () => {
    const b = { min: 500, step: 100, max: 1900 };
    expect(snapGp(1500, b)).toBe(1500);
    expect(snapGp(1550, b)).toBe(1500);
    expect(snapGp(100, b)).toBe(500);
    expect(snapGp(5000, b)).toBe(1900);
    expect(snapGp(800, { min: 500, step: 100, max: 0 })).toBe(0);
  });
  it('starts at the last discount used, else the largest', () => {
    expect(defaultGp({ options: [500, 1000, 1400, 1900], rules, recent: [rec(800, 'item'), rec(1500)] })).toBe(1500);
    expect(defaultGp({ options: [500, 1000, 1400, 1900], rules, recent: [] })).toBe(1900);
    expect(defaultGp({ options: [500, 900], rules, recent: [rec(2200)] })).toBe(900);
    expect(defaultGp({ options: [], rules, recent: [rec(1500)] })).toBe(0);
  });
});

describe('countdown', () => {
  const t0 = Date.UTC(2026, 11, 6, 7, 0, 0);
  it('counts whole seconds up and reports the ring part left', () => {
    const c = countdown(t0 + 300_000, t0 + 1_000, 300);
    expect(c.label).toBe('4:59');
    expect(c.secs).toBe(299);
    expect(c.left).toBeCloseTo(299 / 300);
    expect(c.over).toBe(false);
    expect(countdown(t0 + 300_000, t0 + 400, 300).label).toBe('5:00');
    expect(countdown(t0 + 300_000, t0 + 299_500, 300).label).toBe('0:01');
  });
  it('is over at 0', () => {
    const c = countdown(new Date(t0).toISOString(), t0, 300);
    expect(c).toMatchObject({ secs: 0, label: '0:00', left: 0, over: true });
    expect(countdown(t0, t0 + 5_000, 300).over).toBe(true);
  });
});

describe('dates in Bangkok', () => {
  const now = Date.UTC(2026, 11, 6, 9, 0); // 16:00 Bangkok
  it('today vs another day', () => {
    expect(whenParts('2026-12-06T07:32:00Z', 'th', now)).toEqual({ today: true, date: expect.any(String), time: '14:32' });
    // 17:30 UTC on the 5th = 00:30 on the 6th in Bangkok → today
    expect(whenParts('2026-12-05T17:30:00Z', 'en', now).today).toBe(true);
    const p = whenParts('2026-11-12T08:10:00Z', 'th', now);
    expect(p).toMatchObject({ today: false, time: '15:10' });
    expect(p.date).toBe('12 พ.ย.');
    expect(whenParts('2026-11-12T08:10:00Z', 'en', now).date).toBe('12 Nov');
    expect(whenParts('2025-11-12T08:10:00Z', 'en', now).date).toBe('12 Nov 2025');
  });
  it('season end date (Buddhist year in Thai)', () => {
    expect(bkkLongDate('2027-03-31T16:59:59.999Z', 'th')).toBe('31 มี.ค. 2570');
    expect(bkkLongDate('2027-03-31T16:59:59.999Z', 'en')).toBe('31 Mar 2027');
    expect(bkkLongDate('2027-03-31T16:59:59.999Z', 'zh')).toBe('2027年3月31日');
  });
});

describe('misc', () => {
  it('loc falls back to Thai', () => {
    expect(loc({ th: 'ร้าน', en: 'Shop' }, 'zh')).toBe('ร้าน');
    expect(loc({ th: 'ร้าน', en: 'Shop' }, 'en')).toBe('Shop');
    expect(loc(null, 'th')).toBe('');
  });
  it('short code as XXXX-XXXX', () => {
    expect(shortCodeLabel('K7Q2M4XP')).toBe('K7Q2-M4XP');
  });
});
