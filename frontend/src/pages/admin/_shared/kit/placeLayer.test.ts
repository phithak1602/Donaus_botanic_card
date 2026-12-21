import { describe, expect, it } from 'vitest';
import { placeLayer } from './placeLayer';

const view = { width: 1440, height: 900 };
const at = (left: number, top: number, width = 44, height = 44) => ({ left, top, width, height });

describe('placeLayer', () => {
  it('opens under its button and lines up with the wanted edge', () => {
    expect(placeLayer(at(1000, 100), { width: 208, height: 200 }, view, 'end')).toMatchObject({ left: 836, top: 148 });
    expect(placeLayer(at(300, 100, 250), { width: 540, height: 520 }, view, 'start')).toMatchObject({
      left: 300,
      top: 148,
    });
  });

  it('opens upwards near the bottom of the window', () => {
    expect(placeLayer(at(1000, 800), { width: 208, height: 200 }, view, 'end').top).toBe(596);
  });

  it('never leaves the window on a phone', () => {
    const p = placeLayer(at(16, 300, 250), { width: 358, height: 700 }, { width: 390, height: 844 }, 'start');
    expect(p.left).toBeGreaterThanOrEqual(8);
    expect(p.left + 358).toBeLessThanOrEqual(382);
    expect(p.top).toBeGreaterThanOrEqual(8);
    expect(p.top + Math.min(700, p.maxHeight)).toBeLessThanOrEqual(836);
  });

  it('gives a layer taller than the window its own scroll height', () => {
    const p = placeLayer(at(10, 10), { width: 200, height: 2000 }, { width: 390, height: 600 }, 'start');
    expect(p).toMatchObject({ top: 8, maxHeight: 584 });
  });
});
