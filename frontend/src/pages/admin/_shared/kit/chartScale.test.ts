import { describe, expect, it } from 'vitest';
import { columnScale } from './chartScale';

describe('columnScale', () => {
  it('stays inside the given width for one to four hundred columns', () => {
    for (const width of [280, 520, 1040]) {
      for (const n of [1, 7, 30, 31, 90, 400]) {
        const s = columnScale(n, width, 5, 3);
        expect(s.slot * n).toBeLessThanOrEqual(width + 0.01);
        expect(s.bar).toBeGreaterThan(0);
        expect(s.bar).toBeLessThanOrEqual(s.slot);
        expect(s.bar).toBeLessThanOrEqual(72);
      }
    }
  });

  it('thins the labels so none touch, counting back from the last column', () => {
    const s = columnScale(400, 1040, 9, 3);
    const shown = Array.from({ length: 400 }, (_, i) => i).filter(s.showsLabel);
    expect(shown).toContain(399);
    for (let i = 1; i < shown.length; i++) expect((shown[i] - shown[i - 1]) * s.slot).toBeGreaterThanOrEqual(9 * 8);
    expect(columnScale(7, 520, 7, 3).showsLabel(0)).toBe(true);
  });

  it('writes the numbers only where they fit', () => {
    expect(columnScale(7, 520, 9, 3).showsValues).toBe(true);
    expect(columnScale(90, 520, 9, 3).showsValues).toBe(false);
  });
});
