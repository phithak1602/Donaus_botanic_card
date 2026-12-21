import { describe, expect, it } from 'vitest';
import { dayCount, isRange, monthGrid, parseThaiDate, presetRange, rangeText } from './dates';

const TODAY = '2026-12-21';

describe('presetRange', () => {
  it('counts the last days including today', () => {
    expect(presetRange('today', TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(presetRange('yesterday', TODAY)).toEqual({ from: '2026-12-20', to: '2026-12-20' });
    expect(presetRange('last7', TODAY)).toEqual({ from: '2026-12-15', to: TODAY });
    expect(presetRange('last30', TODAY)).toEqual({ from: '2026-11-22', to: TODAY });
  });

  it('ends this month today and covers all of last month', () => {
    expect(presetRange('month', TODAY)).toEqual({ from: '2026-12-01', to: TODAY });
    expect(presetRange('lastMonth', TODAY)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(presetRange('lastMonth', '2027-01-05')).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(presetRange('lastMonth', '2028-03-31')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });

  it('starts the season on its first day, never later than today and never over 400 days', () => {
    expect(presetRange('season', TODAY, '2026-10-01')).toEqual({ from: '2026-10-01', to: TODAY });
    expect(presetRange('season', TODAY, '2027-01-01')).toEqual({ from: TODAY, to: TODAY });
    const long = presetRange('season', TODAY, '2020-01-01');
    expect(dayCount(long)).toBe(400);
    expect(long.to).toBe(TODAY);
  });
});

describe('rangeText', () => {
  it('writes the year once when both days share it', () => {
    expect(rangeText({ from: '2026-12-15', to: TODAY })).toBe('15 ธ.ค. ถึง 21 ธ.ค. 2569');
    expect(rangeText({ from: '2025-12-30', to: '2026-01-02' })).toBe('30 ธ.ค. 2568 ถึง 2 ม.ค. 2569');
    expect(rangeText({ from: TODAY, to: TODAY })).toBe('21 ธ.ค. 2569');
  });
});

describe('isRange', () => {
  it('accepts only real days in order, not after today, at most 400 days', () => {
    expect(isRange({ from: '2026-12-15', to: TODAY }, TODAY)).toBe(true);
    expect(isRange({ from: '2026-02-30', to: '2026-03-02' }, TODAY)).toBe(false);
    expect(isRange({ from: TODAY, to: '2026-12-15' }, TODAY)).toBe(false);
    expect(isRange({ from: TODAY, to: '2026-12-22' }, TODAY)).toBe(false);
    expect(isRange({ from: '2024-01-01', to: TODAY }, TODAY)).toBe(false);
  });
});

describe('parseThaiDate', () => {
  it('reads the ways staff type a day', () => {
    expect(parseThaiDate('21 ธ.ค. 2569')).toBe(TODAY);
    expect(parseThaiDate('21 ธันวาคม 2569')).toBe(TODAY);
    expect(parseThaiDate(' 21/12/2569 ')).toBe(TODAY);
    expect(parseThaiDate('1-2-2569')).toBe('2026-02-01');
    expect(parseThaiDate('2026-12-21')).toBe(TODAY);
  });

  it('refuses days that do not exist', () => {
    for (const s of ['', '31/2/2569', '21/13/2569', 'พรุ่งนี้', '21/12/26']) expect(parseThaiDate(s)).toBeNull();
  });
});

describe('monthGrid', () => {
  it('starts weeks on Sunday and always has six rows so the panel keeps its height', () => {
    const g = monthGrid('2026-12');
    expect(g).toHaveLength(6);
    expect(g[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
  });
});
