import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageScale, screenBox, viewSize } from './pageScale';

function page(shown: number, laidOut: number) {
  vi.spyOn(document.documentElement, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, shown, 0));
  vi.spyOn(document.documentElement, 'offsetWidth', 'get').mockReturnValue(laidOut);
}

afterEach(() => vi.restoreAllMocks());

describe('page scale', () => {
  it('is 1 on a page shown at its own size, rounding included', () => {
    page(1280, 1280);
    expect(pageScale()).toBe(1);
    page(1279.6, 1280);
    expect(pageScale()).toBe(1);
  });

  it('is 1 before the page has a size', () => {
    page(0, 0);
    expect(pageScale()).toBe(1);
    page(0, 208);
    expect(pageScale()).toBe(1);
  });

  it('turns what the screen shows into the units the page is drawn in', () => {
    page(1440, 1600);
    vi.stubGlobal('innerWidth', 1455);
    vi.stubGlobal('innerHeight', 900);
    const el = document.createElement('button');
    el.getBoundingClientRect = () => new DOMRect(900, 450, 90, 36);
    expect(pageScale()).toBeCloseTo(0.9, 6);
    const box = screenBox(el);
    expect([box.left, box.top, box.width, box.height, box.bottom].map(Math.round)).toEqual([1000, 500, 100, 40, 540]);
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1440);
    expect([viewSize().width, viewSize().height].map(Math.round)).toEqual([1600, 1000]);
    vi.unstubAllGlobals();
  });
});
