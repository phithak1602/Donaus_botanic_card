import { describe, expect, it } from 'vitest';
import {
  SCALE_MAX,
  SCALE_MIN,
  clampPose,
  clampScale,
  containRect,
  coverCrop,
  outputScale,
  pinchScale,
  sourceForRegion,
} from './sticker';

describe('sticker scale', () => {
  it('clamps to the allowed range', () => {
    expect(clampScale(1)).toBe(1);
    expect(clampScale(10)).toBe(SCALE_MAX);
    expect(clampScale(0)).toBe(SCALE_MIN);
    expect(clampScale(Number.NaN)).toBe(1);
  });
  it('pinch scales with the finger distance', () => {
    expect(pinchScale(1, 100, 150)).toBeCloseTo(1.5);
    expect(pinchScale(2, 100, 50)).toBeCloseTo(1);
    expect(pinchScale(1, 100, 1000)).toBe(SCALE_MAX);
    expect(pinchScale(1.2, 0, 50)).toBe(1.2);
  });
});

describe('clampPose', () => {
  const base = { x: 100, y: 200, w: 200, h: 300 }; // centre 200, 350
  const stage = { w: 390, h: 694 };
  it('keeps an offset that leaves the centre inside', () => {
    expect(clampPose({ dx: -50, dy: 40, scale: 1 }, base, stage)).toEqual({ dx: -50, dy: 40, scale: 1 });
  });
  it('stops the centre at the stage edges', () => {
    expect(clampPose({ dx: -500, dy: 900, scale: 9 }, base, stage)).toEqual({ dx: -200, dy: 344, scale: SCALE_MAX });
    expect(clampPose({ dx: 500, dy: -900, scale: 1 }, base, stage)).toEqual({ dx: 190, dy: -350, scale: 1 });
  });
});

describe('cover / contain', () => {
  it('cover crops the sides of a wide source in a tall box', () => {
    // 1280×720 video in a 390×844 box → full height, centred 332.7 px wide strip
    const c = coverCrop(1280, 720, 390, 844);
    expect(c.h).toBeCloseTo(720);
    expect(c.w).toBeCloseTo((390 / 844) * 720);
    expect(c.x).toBeCloseTo((1280 - c.w) / 2);
    expect(c.y).toBeCloseTo(0);
  });
  it('maps a region of the element to the source', () => {
    const box = { x: 0, y: 0, w: 390, h: 844 };
    const s = sourceForRegion(1280, 720, box, { x: 20, y: 20, w: 350, h: 668 });
    const k = 720 / 844;
    const crop = coverCrop(1280, 720, 390, 844);
    expect(s.x).toBeCloseTo(crop.x + 20 * k);
    expect(s.y).toBeCloseTo(20 * k);
    expect(s.w).toBeCloseTo(350 * k);
    expect(s.h).toBeCloseTo(668 * k);
  });
  it('mirrors the region for the front camera', () => {
    const box = { x: 0, y: 0, w: 400, h: 400 };
    const s = sourceForRegion(400, 400, box, { x: 0, y: 0, w: 100, h: 100 }, true);
    expect(s).toEqual({ x: 300, y: 0, w: 100, h: 100 });
  });
  it('contain centres the image in its box', () => {
    expect(containRect(100, 200, { x: 0, y: 0, w: 200, h: 200 })).toEqual({ x: 50, y: 0, w: 100, h: 200 });
  });
  it('output scale aims at about 1080 px wide', () => {
    expect(outputScale(350, 1)).toBeCloseTo(1080 / 350);
    expect(outputScale(200, 3)).toBe(4);
    expect(outputScale(1200, 2)).toBe(2);
  });
});
