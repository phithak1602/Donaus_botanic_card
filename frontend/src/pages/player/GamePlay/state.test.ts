import { describe, expect, it } from 'vitest';
import { fallbackKind } from './state';

describe('fallbackKind', () => {
  it('reads GameIntro state { missing, forced }', () => {
    expect(fallbackKind({ missing: ['camera', 'gyro'], forced: false })).toBe('camera');
    expect(fallbackKind({ missing: ['gyro'], forced: false })).toBe('gyro');
    expect(fallbackKind({ missing: ['webgl'] })).toBe('webgl');
    expect(fallbackKind({ missing: [], forced: true })).toBe('staff');
  });

  it('reads GamePlay onFallback reasons', () => {
    expect(fallbackKind({ reason: 'missing:gyro' })).toBe('gyro');
    expect(fallbackKind({ reason: 'camera:denied' })).toBe('camera');
    expect(fallbackKind({ reason: 'staff', forced: true })).toBe('staff');
    expect(fallbackKind({ reason: 'unavailable' })).toBe('other');
  });

  it('without state: the station switch, else the design case (camera)', () => {
    expect(fallbackKind(null, true)).toBe('staff');
    expect(fallbackKind(null)).toBe('camera');
    expect(fallbackKind({ missing: [] })).toBe('camera');
  });
});
