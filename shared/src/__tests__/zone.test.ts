import { describe, expect, it } from 'vitest';
import {
  inPlayZone,
  metresOutsideZone,
  validPlayZone,
  zoneAllowanceM,
  ZONE_ACCURACY_CAP_M,
  type PlayZone,
} from '../rules/zone';
import { DEFAULT_SETTINGS } from '../defaults';

const ZONE: PlayZone = {
  enabled: true,
  south: 18.886315,
  west: 98.8611,
  north: 18.888385,
  east: 98.86285,
  margin_m: 50,
};
const M_LAT = 1 / 111_320;
const mLng = (m: number) => m / (111_320 * Math.cos((((ZONE.south + ZONE.north) / 2) * Math.PI) / 180));
const mid = { lat: (ZONE.south + ZONE.north) / 2, lng: (ZONE.west + ZONE.east) / 2 };

describe('play zone (greenhouse complex + margin)', () => {
  it('a point inside the bounds is 0 m outside and in the zone', () => {
    expect(metresOutsideZone(ZONE, mid)).toBe(0);
    expect(inPlayZone(ZONE, { ...mid, accuracy: null })).toBe(true);
    expect(inPlayZone(ZONE, { lat: ZONE.south, lng: ZONE.west, accuracy: 0 })).toBe(true);
  });

  it('measures metres past an edge and past a corner', () => {
    expect(metresOutsideZone(ZONE, { lat: ZONE.south - 40 * M_LAT, lng: mid.lng })).toBeCloseTo(40, 3);
    expect(metresOutsideZone(ZONE, { lat: mid.lat, lng: ZONE.east + mLng(30) })).toBeCloseTo(30, 3);
    expect(metresOutsideZone(ZONE, { lat: ZONE.north + 30 * M_LAT, lng: ZONE.west - mLng(40) })).toBeCloseTo(50, 3);
  });

  it('the margin covers GPS error just outside the edge', () => {
    expect(inPlayZone(ZONE, { lat: ZONE.south - 49 * M_LAT, lng: mid.lng, accuracy: null })).toBe(true);
    expect(inPlayZone(ZONE, { lat: ZONE.south - 51 * M_LAT, lng: mid.lng, accuracy: null })).toBe(false);
  });

  it('adds the reported accuracy, capped at 100 m', () => {
    expect(inPlayZone(ZONE, { lat: ZONE.north + 60 * M_LAT, lng: mid.lng, accuracy: 15 })).toBe(true);
    expect(inPlayZone(ZONE, { lat: ZONE.north + 60 * M_LAT, lng: mid.lng, accuracy: 5 })).toBe(false);
    expect(zoneAllowanceM(ZONE, 5000)).toBe(50 + ZONE_ACCURACY_CAP_M);
    expect(inPlayZone(ZONE, { lat: ZONE.north + 149 * M_LAT, lng: mid.lng, accuracy: 5000 })).toBe(true);
    expect(inPlayZone(ZONE, { lat: ZONE.north + 151 * M_LAT, lng: mid.lng, accuracy: 5000 })).toBe(false);
  });

  it('ignores a negative or non-finite accuracy', () => {
    expect(zoneAllowanceM(ZONE, -20)).toBe(50);
    expect(zoneAllowanceM(ZONE, Number.NaN)).toBe(50);
  });

  it('a point far away (the city) is outside', () => {
    expect(inPlayZone(ZONE, { lat: 18.7883, lng: 98.9853, accuracy: 10 })).toBe(false);
  });

  it('rejects positions that are not numbers or not on Earth', () => {
    expect(inPlayZone(ZONE, { lat: Number.NaN, lng: mid.lng, accuracy: 0 })).toBe(false);
    expect(inPlayZone(ZONE, { lat: 95, lng: mid.lng, accuracy: 0 })).toBe(false);
  });

  it('reads a settings value safely', () => {
    expect(validPlayZone(null)).toBeNull();
    expect(validPlayZone({ enabled: true, south: 1, west: 2, north: 0, east: 3 })).toBeNull();
    expect(validPlayZone({ enabled: 'yes', south: 1, west: 2, north: 1.1, east: 3 })).toEqual({
      enabled: false,
      south: 1,
      west: 2,
      north: 1.1,
      east: 3,
      margin_m: 0,
    });
    expect(validPlayZone(ZONE)).toEqual(ZONE);
  });

  it('the seed zone is the greenhouse map area with a 30 m margin, switched on', () => {
    expect(validPlayZone(DEFAULT_SETTINGS.play_zone)).toEqual({ ...ZONE, margin_m: 30 });
  });
});
