import { describe, expect, it } from 'vitest';
import type { ExploreSpot } from '@bcq/shared';
import { alertable, nearbySpot, spotRadius } from './proximity';

const M = 1 / 111_320; // ≈ 1 m of latitude in degrees
const HOME = { lat: 18.9, lng: 98.86 };
const spot = (id: number, northM: number | null, over: Partial<ExploreSpot> = {}): ExploreSpot => ({
  id,
  code: `E${id}`,
  name: { th: `จุด ${id}` },
  plant: { id: id + 10, scientific: 'x', art: null },
  template_id: id,
  lat: northM == null ? null : HOME.lat + northM * M,
  lng: northM == null ? null : HOME.lng,
  radius_m: 25,
  found: false,
  card_id: null,
  best_step: null,
  atk: null,
  tier: null,
  plays_today: 0,
  plays_left: 3,
  ...over,
});

describe('nearbySpot', () => {
  it('picks the nearest spot inside its radius', () => {
    const r = nearbySpot([spot(1, 20), spot(2, 10), spot(3, 60)], HOME, new Set());
    expect(r?.spot.id).toBe(2);
    expect(r?.distance).toBeCloseTo(10, 0);
  });
  it('nothing when outside every radius, or without a position', () => {
    expect(nearbySpot([spot(1, 30)], HOME, new Set())).toBeNull();
    expect(nearbySpot([spot(1, 5)], null, new Set())).toBeNull();
    expect(nearbySpot(undefined, HOME, new Set())).toBeNull();
  });
  it('honours each spot radius', () => {
    expect(nearbySpot([spot(1, 30, { radius_m: 40 })], HOME, new Set())?.spot.id).toBe(1);
  });
  it('skips spots without coordinates, played today, without plays left, or already alerted', () => {
    const list = [spot(1, null), spot(2, 5, { plays_today: 1 }), spot(3, 5, { plays_left: 0 }), spot(4, 5)];
    expect(nearbySpot(list, HOME, new Set([4]))).toBeNull();
    expect(nearbySpot(list, HOME, new Set())?.spot.id).toBe(4);
  });
  it('a spot found on an earlier day can alert again (play to upgrade)', () => {
    expect(alertable(spot(1, 5, { found: true, best_step: 6 }), new Set())).toBe(true);
  });
  it('radius falls back to settings when the spot has none', () => {
    expect(spotRadius(spot(1, 0, { radius_m: 0 }), 25)).toBe(25);
    expect(spotRadius(spot(1, 0, { radius_m: 30 }), 25)).toBe(30);
  });
});
