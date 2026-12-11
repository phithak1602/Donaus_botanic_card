import { describe, expect, it } from 'vitest';
import { compassHeading, followAngle } from './heading';

describe('compassHeading', () => {
  it('reads the iPhone compass heading as it is in portrait', () => {
    expect(compassHeading({ alpha: 10, absolute: false, webkitCompassHeading: 45 }, 0)).toBe(45);
  });

  it('turns the iPhone heading with the screen in landscape', () => {
    expect(compassHeading({ alpha: null, absolute: false, webkitCompassHeading: 270 }, 90)).toBe(0);
  });

  it('turns an absolute alpha into a clockwise heading', () => {
    expect(compassHeading({ alpha: 0, absolute: true }, 0)).toBe(0);
    expect(compassHeading({ alpha: 90, absolute: true }, 0)).toBe(270);
    expect(compassHeading({ alpha: 270, absolute: true }, 0)).toBe(90);
  });

  it('faces north when the phone top points west in landscape', () => {
    expect(compassHeading({ alpha: 90, absolute: true }, 90)).toBe(0);
  });

  it('ignores a relative alpha that does not know where north is', () => {
    expect(compassHeading({ alpha: 120, absolute: false }, 0)).toBeNull();
  });

  it('ignores an event without any angle', () => {
    expect(compassHeading({ alpha: null, absolute: true }, 0)).toBeNull();
    expect(compassHeading({ alpha: null, absolute: false, webkitCompassHeading: null }, 0)).toBeNull();
  });

  it('ignores a negative iPhone heading, which means the compass is not ready', () => {
    expect(compassHeading({ alpha: 10, absolute: false, webkitCompassHeading: -1 }, 0)).toBeNull();
  });
});

describe('followAngle', () => {
  it('starts at the first heading', () => {
    expect(followAngle(null, 200)).toBe(200);
  });

  it('moves part of the way toward the target', () => {
    expect(followAngle(0, 40, 0.5)).toBe(20);
  });

  it('takes the short way across north instead of spinning around', () => {
    expect(followAngle(350, 10, 0.5)).toBe(360);
    expect(followAngle(10, 350, 0.5)).toBe(0);
  });

  it('keeps counting past one turn so the rotation never jumps back', () => {
    expect(followAngle(720, 10, 1)).toBe(730);
    expect(followAngle(-5, 350, 1)).toBe(-10);
  });
});
