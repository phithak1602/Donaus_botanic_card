import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, nextTreeDay, roundHundreds, treeBlock, treeConfigOf, treeLeft } from '@bcq/shared';
import type { TreeConfig } from '@bcq/shared';

const cfg: TreeConfig = treeConfigOf({});

describe('treeConfigOf', () => {
  it('uses the defaults when the setting is missing', () => {
    expect(treeConfigOf({})).toEqual(DEFAULT_SETTINGS.tree_exchange);
  });

  it('keeps valid values and falls back for broken ones', () => {
    const c = treeConfigOf({ tree_exchange: { ...cfg, per_day: 12, total: -5, start_price: Number.NaN } });
    expect(c.per_day).toBe(12);
    expect(c.total).toBe(100);
    expect(c.start_price).toBe(9000);
  });
});

describe('roundHundreds', () => {
  it('rounds to the nearest hundred', () => {
    expect(roundHundreds(9849)).toBe(9800);
    expect(roundHundreds(9850)).toBe(9900);
  });
});

describe('nextTreeDay', () => {
  const row = (quota: number, given: number, price_gp: number) => ({ quota, given, price_gp });

  it('starts with the first day quota and start price', () => {
    expect(nextTreeDay(null, 0, cfg)).toEqual({ quota: 20, price_gp: 9000 });
  });

  it('raises the price by 10% after a sold out day', () => {
    expect(nextTreeDay(row(20, 20, 9000), 20, cfg)).toEqual({ quota: 10, price_gp: 9900 });
    expect(nextTreeDay(row(10, 10, 9900), 30, cfg)).toEqual({ quota: 10, price_gp: 10900 });
    expect(nextTreeDay(row(10, 10, 10900), 40, cfg)).toEqual({ quota: 10, price_gp: 12000 });
  });

  it('caps the price at the maximum', () => {
    expect(nextTreeDay(row(10, 10, 12000), 50, cfg)).toEqual({ quota: 10, price_gp: 12000 });
  });

  it('lowers the price by 10% and carries leftovers when not sold out', () => {
    expect(nextTreeDay(row(10, 4, 10900), 34, cfg)).toEqual({ quota: 16, price_gp: 9800 });
  });

  it('never goes below the minimum price', () => {
    expect(nextTreeDay(row(10, 4, 9000), 24, cfg)).toEqual({ quota: 16, price_gp: 9000 });
  });

  it('limits the quota to the trees still left', () => {
    expect(nextTreeDay(row(10, 10, 9000), 95, cfg).quota).toBe(5);
    expect(nextTreeDay(row(10, 10, 9000), 100, cfg).quota).toBe(0);
    expect(nextTreeDay(null, 100, cfg).quota).toBe(0);
  });

  it('keeps the price in bounds when yesterday had quota 0', () => {
    const next = nextTreeDay(row(0, 0, 12000), 100, cfg);
    expect(next.quota).toBe(0);
    expect(next.price_gp).toBeGreaterThanOrEqual(cfg.min_price);
    expect(next.price_gp).toBeLessThanOrEqual(cfg.max_price);
  });
});

describe('treeLeft', () => {
  it('subtracts given and live QRs, never below zero', () => {
    expect(treeLeft({ quota: 10, given: 9 }, 1)).toBe(0);
    expect(treeLeft({ quota: 10, given: 9 }, 3)).toBe(0);
    expect(treeLeft({ quota: 10, given: 2 }, 3)).toBe(5);
  });
});

describe('treeBlock', () => {
  const ok = {
    left: 3,
    allGiven: false,
    phoneUsedToday: 0,
    perPhone: 1,
    reviewPending: false,
    available: 9000,
    price: 9000,
  };

  it('returns null when everything passes', () => {
    expect(treeBlock(ok)).toBeNull();
  });

  it('returns each code when only its condition fails', () => {
    expect(treeBlock({ ...ok, allGiven: true })).toBe('TREE_ALL_GIVEN');
    expect(treeBlock({ ...ok, left: 0 })).toBe('TREE_SOLD_OUT_TODAY');
    expect(treeBlock({ ...ok, phoneUsedToday: 1 })).toBe('TREE_PHONE_LIMIT');
    expect(treeBlock({ ...ok, reviewPending: true })).toBe('TREE_REVIEW_PENDING');
    expect(treeBlock({ ...ok, available: 8999 })).toBe('GP_NOT_ENOUGH');
  });

  it('respects the order', () => {
    const all = {
      left: 0,
      allGiven: true,
      phoneUsedToday: 1,
      perPhone: 1,
      reviewPending: true,
      available: 0,
      price: 9000,
    };
    expect(treeBlock(all)).toBe('TREE_ALL_GIVEN');
    expect(treeBlock({ ...all, allGiven: false })).toBe('TREE_SOLD_OUT_TODAY');
    expect(treeBlock({ ...all, allGiven: false, left: 1 })).toBe('TREE_PHONE_LIMIT');
    expect(treeBlock({ ...all, allGiven: false, left: 1, phoneUsedToday: 0 })).toBe('TREE_REVIEW_PENDING');
    expect(treeBlock({ ...all, allGiven: false, left: 1, phoneUsedToday: 0, reviewPending: false })).toBe(
      'GP_NOT_ENOUGH',
    );
  });
});
