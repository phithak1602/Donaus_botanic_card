import { describe, expect, it } from 'vitest';
import { FIT_FLOOR, PAGE_WIDTH, fitZoom, pageWidthAt } from './FitScreen';

describe('fitZoom (FitScreen "fit" pages)', () => {
  it('a page that fits keeps zoom 1 (half a pixel of rounding allowed)', () => {
    expect(fitZoom(600, 664)).toBe(1);
    expect(fitZoom(664.4, 664)).toBe(1);
  });
  it('a taller page is zoomed so it fits (rounded down, never over the screen)', () => {
    const z = fitZoom(830, 740);
    expect(z).toBeCloseTo(0.891, 3);
    expect(830 * z).toBeLessThanOrEqual(740);
  });
  it('never below the floor: the rest scrolls inside the frame', () => {
    expect(fitZoom(2000, 548)).toBe(FIT_FLOOR);
  });
  it('nothing measured yet → 1', () => {
    expect(fitZoom(0, 664)).toBe(1);
    expect(fitZoom(800, 0)).toBe(1);
  });
});

describe('pageWidthAt (every page is equally wide on the screen)', () => {
  it('a zoomed page is laid out wider, so it still shows at the full page width', () => {
    for (const zoom of [1, 0.884, 0.811, FIT_FLOOR]) expect(pageWidthAt(zoom) * zoom).toBeCloseTo(PAGE_WIDTH, 6);
  });
  it('an unzoomed page keeps the 480 px of the page rule', () => {
    expect(pageWidthAt(1)).toBe(480);
  });
});
