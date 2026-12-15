import { describe, expect, it } from 'vitest';
import type { RunStationProgress, StationView } from '@bcq/shared';
import { ART_BOX, DESIGN_BOX, DESIGN_PX_PER_M, DESIGN_SAMPLE_POSITION, LANDMARKS, MAP_BOUNDS, MAP_CALIBRATION, STATION_GEO, STATION_IDS, designToBox, distanceM, geoToDesign, mapView, markerSize, onMap, stationCentre } from './mapGeo';
import { ARRIVE_M, arrivedStation, canOpen, mapStations, nearestStation, nextStation, roundDistance } from './stations';
import { checkinErrorRoute } from '../Scanner/route';
import { ApiError } from '@/api/client';

const IDS = STATION_IDS;
const view = (id: number, extra: Partial<StationView> = {}): StationView => ({ id, name: { th: `S${id}` }, lat: STATION_GEO[id].lat, lng: STATION_GEO[id].lng, active: true, closed_reason: null, game: 'pitcher', fallback_game: 'fb_quiz', force_fallback: false, mascot: 'pruk', plant: { id, name: { th: 'p' }, scientific: 'x', art: null }, ...extra });
const prog = (station_id: number, state: RunStationProgress['state']): RunStationProgress => ({ station_id, state, best_step: null, plays_today: 0, plays_left: 3, checkin: null });
const centres = IDS.map((id) => stationCentre(id));

describe('map calibration (real map, owner 2026-12-09)', () => {
  it('puts the picture edges on the design box edges, north up', () => {
    const [x0, y0] = geoToDesign({ lat: MAP_BOUNDS.north, lng: MAP_BOUNDS.west });
    const [x1, y1] = geoToDesign({ lat: MAP_BOUNDS.south, lng: MAP_BOUNDS.east });
    expect(x0).toBeCloseTo(0, 6);
    expect(y0).toBeCloseTo(0, 6);
    expect(x1).toBeCloseTo(DESIGN_BOX.w, 6);
    expect(y1).toBeCloseTo(DESIGN_BOX.h, 6);
    // the picture is 1440×1800 (4:5) in Web Mercator: a metre is the same length both ways
    const [, yN] = geoToDesign({ lat: 18.8874 + 50 / 111_320, lng: 98.862 });
    const [, yS] = geoToDesign({ lat: 18.8874, lng: 98.862 });
    expect((yS - yN) / 50).toBeCloseTo(DESIGN_PX_PER_M, 1);
    expect(1 / DESIGN_PX_PER_M).toBeCloseTo(0.511, 2); // 184 m across 360 px
    expect(MAP_CALIBRATION.toPx).toBe(geoToDesign);
  });

  it('places every station of the document on the picture, the west row 1 → 6 going north', () => {
    for (const [x, y] of centres) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(DESIGN_BOX.w);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(DESIGN_BOX.h);
    }
    for (let i = 1; i < 6; i++) expect(centres[i][1]).toBeLessThan(centres[i - 1][1]);
    expect(centres[7][0]).toBeGreaterThan(centres[6][0]); // 8, the big house, east of 7
  });

  it('uses database coordinates on the picture and falls back to the document otherwise', () => {
    const moved = { lat: STATION_GEO[1].lat + 0.0001, lng: STATION_GEO[1].lng };
    expect(stationCentre(1, moved)).toEqual(geoToDesign(moved));
    expect(stationCentre(1, { lat: null, lng: null })).toEqual(centres[0]);
    expect(stationCentre(1, { lat: 13.75, lng: 100.5 })).toEqual(centres[0]); // a typo far away
    expect(onMap({ lat: 13.75, lng: 100.5 })).toBe(false);
    expect(onMap(DESIGN_SAMPLE_POSITION)).toBe(true);
  });

  it('keeps the design box unchanged and follows the picture at other widths', () => {
    expect(designToBox(38, 99, 360, 450)).toEqual([38, 99]);
    const [cx] = designToBox(180, 225, 456, 450);
    expect(cx).toBeCloseTo(228, 5); // the centre stays the centre
  });
});

describe('map view (one-screen map page)', () => {
  const sizes: [number, number, number][] = [
    [360, 420, 0],
    [351, 380, 150], // iPhone SE in Safari
    [366, 470, 150], // 390-wide phones
    [404, 560, 170],
    [456, 700, 150],
    [351, 360, 175], // the smallest map box (min-height) with a tall card
  ];
  it('keeps every station and label inside the box, above the card', () => {
    for (const [w, h, card] of sizes) {
      const v = mapView(w, h, card);
      const m = markerSize(v.s);
      for (const [x, y] of centres) {
        const cx = x * v.s + v.ox;
        const cy = y * v.s + v.oy;
        expect(cx - m / 2).toBeGreaterThanOrEqual(-0.5);
        expect(cx + m / 2).toBeLessThanOrEqual(w + 0.5);
        expect(cy - m / 2).toBeGreaterThanOrEqual(-0.5);
        expect(cy + m / 2).toBeLessThanOrEqual(h - card + 0.5);
      }
      for (const l of LANDMARKS) expect(l.y * v.s + v.oy).toBeLessThanOrEqual(h - card + 0.5);
    }
  });

  it('fills the whole box with the artwork on phone-sized map boxes (no empty bands)', () => {
    for (const [w, h] of [
      [360, 476], // 390 × 664
      [345, 358], // iPhone SE in Safari
      [400, 550], // 430 × 740
      [290, 300], // 320 × 480
    ]) {
      const v = mapView(w, h);
      expect(v.ox + ART_BOX.x * v.s).toBeLessThanOrEqual(0.5);
      expect(v.ox + (ART_BOX.x + ART_BOX.w) * v.s).toBeGreaterThanOrEqual(w - 0.5);
      expect(v.oy + ART_BOX.y * v.s).toBeLessThanOrEqual(0.5);
      expect(v.oy + (ART_BOX.y + ART_BOX.h) * v.s).toBeGreaterThanOrEqual(h - 0.5);
      const m = markerSize(v.s);
      for (const [, y] of centres) {
        const cy = y * v.s + v.oy;
        expect(cy - m / 2).toBeGreaterThanOrEqual(-0.5);
        expect(cy + m / 2).toBeLessThanOrEqual(h + 0.5);
      }
      // phones 375 px and wider: the markers of the west row (houses 12 m apart) do not overlap
      if (w >= 340) for (let i = 1; i < 6; i++) expect(Math.hypot(centres[i][0] - centres[i - 1][0], centres[i][1] - centres[i - 1][1]) * v.s).toBeGreaterThanOrEqual(m);
    }
  });

  it('is the design at the design size and leaves no gap when the artwork can fill the box', () => {
    expect(mapView(360, 476).s).toBeGreaterThanOrEqual(1); // a 390-wide phone: the park a little closer than the whole picture
    const v = mapView(300, 600, 150); // the artwork is wider than the box at this zoom
    expect(v.ox + ART_BOX.x * v.s).toBeLessThanOrEqual(0.001);
    expect(v.ox + (ART_BOX.x + ART_BOX.w) * v.s).toBeGreaterThanOrEqual(300 - 0.001);
    expect(v.oy + ART_BOX.y * v.s).toBeLessThanOrEqual(0.001);
    expect(markerSize(0.4)).toBe(26);
    expect(markerSize(1.5)).toBe(33);
    expect(markerSize(3)).toBe(38);
  });
});

describe('stations on the map', () => {
  const views = IDS.map((id) => view(id));
  it('nearest open station not yet passed = 1, 30 m up the walkway from the car park in the sample', () => {
    const list = mapStations(views, [7, 8, 10].map((id) => prog(id, 'passed')), IDS);
    const n = nearestStation(list, DESIGN_SAMPLE_POSITION)!;
    expect(n.id).toBe(1);
    expect(roundDistance(n.distance)).toEqual({ unit: 'm', value: 30 });
  });

  it('skips closed stations and falls back to passed ones when all are passed', () => {
    const closed = views.map((v) => (v.id === 1 ? { ...v, active: false } : v));
    expect(nearestStation(mapStations(closed, [], IDS), DESIGN_SAMPLE_POSITION)!.id).not.toBe(1);
    const allDone = mapStations(views, IDS.map((id) => prog(id, 'passed')), IDS);
    expect(nearestStation(allDone, DESIGN_SAMPLE_POSITION)!.id).toBe(1);
    expect(nearestStation(allDone, null)).toBeNull();
  });

  it('opens a station only once checked in or played', () => {
    const list = mapStations(views, [prog(1, 'ready'), prog(2, 'passed'), prog(3, 'perfect')], IDS);
    expect(list.map(canOpen).slice(0, 4)).toEqual([true, true, true, false]);
    expect(nextStation(list)!.id).toBe(1);
    const closed = mapStations([{ ...views[0], active: false }], [prog(1, 'ready')], [1]);
    expect(canOpen(closed[0])).toBe(false);
  });

  it('rounds distances', () => {
    expect(roundDistance(3)).toEqual({ unit: 'm', value: 10 });
    expect(roundDistance(1234)).toEqual({ unit: 'km', value: 1.2 });
    expect(distanceM({ lat: 0, lng: 0 }, { lat: 0, lng: 0 })).toBe(0);
  });
});

describe('scanner error routes', () => {
  it('maps check-in errors to pages', () => {
    expect(checkinErrorRoute(new ApiError('QR_INVALID', 400))).toBe('/err/qr');
    expect(checkinErrorRoute(new ApiError('STATION_CLOSED', 409, undefined, { nearest_open: 4 }))).toBe('/err/station-closed?nearest=4');
    expect(checkinErrorRoute(new ApiError('STATION_CLOSED', 409, undefined, { nearest_open: null }))).toBe('/err/station-closed');
    expect(checkinErrorRoute(new ApiError('NO_RUN', 409))).toBe('/start/mode');
    expect(checkinErrorRoute(new ApiError('OFFLINE', 0))).toBe('/err/offline');
    expect(checkinErrorRoute(new ApiError('HTTP_500', 500))).toBeNull();
  });
});

describe('arriving at a station', () => {
  const views = IDS.map((id) => view(id));
  const at = (id: number, northM = 0, accuracy = 5) => ({ lat: STATION_GEO[id].lat + northM / 111_320, lng: STATION_GEO[id].lng, accuracy });

  it('names the station the player stands at', () => {
    expect(arrivedStation(mapStations(views, [], IDS), at(8))).toBe(8);
  });

  it('picks the closest one where the west row stands 12 m apart', () => {
    expect(arrivedStation(mapStations(views, [], IDS), at(3, 2))).toBe(3);
  });

  it('says nothing further away than the radius plus the GPS error it allows', () => {
    const list = mapStations(views, [], IDS);
    expect(arrivedStation(list, at(8, ARRIVE_M + 30, 5))).toBeNull();
    expect(arrivedStation(list, at(8, ARRIVE_M + 10, 15))).toBe(8);
    expect(arrivedStation(list, at(8, ARRIVE_M * 2 + 5, 500))).toBeNull();
  });

  it('skips stations already checked in, played, closed or without a position', () => {
    expect(arrivedStation(mapStations(views, [prog(8, 'ready')], IDS), at(8))).toBeNull();
    expect(arrivedStation(mapStations(views, [prog(8, 'passed')], IDS), at(8))).toBeNull();
    expect(arrivedStation(mapStations(IDS.map((id) => view(id, id === 8 ? { active: false } : {})), [], IDS), at(8))).toBeNull();
    expect(arrivedStation(mapStations(IDS.map((id) => view(id, id === 8 ? { lat: null, lng: null } : {})), [], IDS), at(8))).toBeNull();
  });

  it('says nothing without a position', () => {
    expect(arrivedStation(mapStations(views, [], IDS), null)).toBeNull();
  });
});
