import { describe, expect, it } from 'vitest';
import { pageWindow } from './pageWindow';

describe('pageWindow', () => {
  it('shows every page while they fit', () => {
    expect(pageWindow(1, 1)).toEqual([1]);
    expect(pageWindow(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('always fills seven slots beyond that so the buttons do not move', () => {
    expect(pageWindow(1, 20)).toEqual([1, 2, 3, 4, 5, null, 20]);
    expect(pageWindow(4, 20)).toEqual([1, 2, 3, 4, 5, null, 20]);
    expect(pageWindow(5, 20)).toEqual([1, null, 4, 5, 6, null, 20]);
    expect(pageWindow(16, 20)).toEqual([1, null, 15, 16, 17, null, 20]);
    expect(pageWindow(17, 20)).toEqual([1, null, 16, 17, 18, 19, 20]);
    for (let p = 1; p <= 20; p++) {
      const w = pageWindow(p, 20);
      expect(w).toHaveLength(7);
      expect(w).toContain(p);
    }
  });

  it('keeps an out-of-range page inside the list', () => {
    expect(pageWindow(99, 20)).toContain(20);
    expect(pageWindow(0, 0)).toEqual([1]);
  });
});
