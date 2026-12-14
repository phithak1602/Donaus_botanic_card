// MapScreen geometry: where things sit on the map picture and how a GPS position becomes a point on it. Everything
// about the map's calibration lives in this one file.
//
// 1. The picture (owner, 2026-12-09: "use the real map", style B) is the glasshouse area drawn from OpenStreetMap
//    data by tools/greenhouse-map.mjs (map_greenhouse.webp, 1440×1800, north up, Web Mercator). MAP_BOUNDS are the
//    lat/lng of its edges and must stay equal to BOUNDS in that script. Design space = the whole picture at 360 px
//    wide (360×450), so a lat/lng turns into design px directly (`geoToDesign`): no fitting, and the "you are here"
//    dot works without any station coordinates.
// 2. Stations sit at their lat/lng from the database (AdminStations; migration 013 = "สรุปโรงเรือนและพรรณไม้ กลุ่ม
//    อาคารเรือนกระจก", 2026-12-03: the end of each house on the walkway). A station without coordinates, or with
//    coordinates off the picture (a typo), sits at the same document's position (STATION_GEO), so the map never
//    loses a station.
// 3. Other widths (320–480 px): design px → image px (design cover transform) → box px (current cover transform).
//    `designToBox()` does both.
import type { I18nText, Lang } from '@bcq/shared';

export const DESIGN_BOX = { w: 360, h: 450 };
export const MAP_IMAGE = { w: 1440, h: 1800 };
export const MAP_BOUNDS = { north: 18.888385, south: 18.886315, west: 98.8611, east: 98.86285 };
/** reference marker size: proportions of the marker (ring, badge, number, ▼) are given for a 46 px marker */
export const MARKER = 46;

export interface GeoPoint {
  lat: number;
  lng: number;
}

const M_PER_DEG = 111_320;
const mercY = (lat: number) => {
  const r = (lat * Math.PI) / 180;
  return Math.log(Math.tan(r) + 1 / Math.cos(r));
};

/** lat/lng → design px (may fall outside the picture). */
export function geoToDesign(p: GeoPoint): [number, number] {
  const b = MAP_BOUNDS;
  return [((p.lng - b.west) / (b.east - b.west)) * DESIGN_BOX.w, ((mercY(b.north) - mercY(p.lat)) / (mercY(b.north) - mercY(b.south))) * DESIGN_BOX.h];
}

/** Is the point on the picture? */
export const onMap = (p: GeoPoint) => p.lat <= MAP_BOUNDS.north && p.lat >= MAP_BOUNDS.south && p.lng >= MAP_BOUNDS.west && p.lng <= MAP_BOUNDS.east;

/** design px per metre */
export const DESIGN_PX_PER_M = DESIGN_BOX.w / ((MAP_BOUNDS.east - MAP_BOUNDS.west) * M_PER_DEG * Math.cos((((MAP_BOUNDS.north + MAP_BOUNDS.south) / 2) * Math.PI) / 180));

/** The 10 stations as in "สรุปโรงเรือนและพรรณไม้ กลุ่มอาคารเรือนกระจก" (2026-12-03), = migration 013. */
export const STATION_GEO: Record<number, GeoPoint> = {
  1: { lat: 18.887038, lng: 98.861859 },
  2: { lat: 18.887137, lng: 98.861823 },
  3: { lat: 18.887255, lng: 98.861785 },
  4: { lat: 18.88736, lng: 98.86174 },
  5: { lat: 18.887473, lng: 98.861706 },
  6: { lat: 18.887582, lng: 98.861664 },
  7: { lat: 18.887372, lng: 98.862043 },
  8: { lat: 18.887941, lng: 98.862371 },
  9: { lat: 18.88785, lng: 98.861904 },
  10: { lat: 18.887962, lng: 98.861781 },
};
export const STATION_IDS = Object.keys(STATION_GEO).map(Number);

/** Centre of a station's marker in design px: its database lat/lng when on the picture, else STATION_GEO. */
export function stationCentre(id: number, at?: { lat: number | null; lng: number | null } | null): [number, number] {
  const own = at?.lat != null && at.lng != null ? { lat: at.lat, lng: at.lng } : null;
  return geoToDesign(own && onMap(own) ? own : STATION_GEO[id]);
}

/** Outdoor places with a label (lat/lng; same document). The rose bed and the mussaenda have no position yet:
 *  no label until staff give one (DECISIONS.md). */
const LANDMARK_GEO: { key: string; lat: number; lng: number }[] = [
  // the grass tree in front of the medicinal plants house (station 4), on the walkway side
  { key: 'common_grass_tree', lat: 18.88722, lng: 98.8619 },
  // the round plaza west of stations 9 and 10
  { key: 'mapscreen_plaza', lat: 18.88774, lng: 98.86163 },
];
/** Label top-left corners in design px. */
export const LANDMARKS: { key: string; x: number; y: number }[] = LANDMARK_GEO.map((l) => {
  const [x, y] = geoToDesign(l);
  return { key: l.key, x, y };
});
/** the car park sign is drawn on the picture: no label of ours */
export const PARKING_PX: [number, number] | null = null;
/** the car park the walk starts from (drawn "P"), kept in view with the stations */
const PARKING_GEO: GeoPoint = { lat: 18.88676, lng: 98.8626 };
/** most of the west row's houses (the stations sit at their east ends) */
const WEST_ROW_GEO: GeoPoint = { lat: 18.88733, lng: 98.8614 };

interface Cover {
  s: number;
  ox: number;
  oy: number;
}
function cover(w: number, h: number): Cover {
  const s = Math.max(w / MAP_IMAGE.w, h / MAP_IMAGE.h);
  return { s, ox: (w - MAP_IMAGE.w * s) / 2, oy: (h - MAP_IMAGE.h * s) / 2 };
}
const DESIGN_COVER = cover(DESIGN_BOX.w, DESIGN_BOX.h);

/** A point in the design box → the same point of the picture in a box of w×h. */
export function designToBox(x: number, y: number, w: number, h: number): [number, number] {
  if (w === DESIGN_BOX.w && h === DESIGN_BOX.h) return [x, y];
  const ix = (x - DESIGN_COVER.ox) / DESIGN_COVER.s;
  const iy = (y - DESIGN_COVER.oy) / DESIGN_COVER.s;
  const c = cover(w, h);
  return [ix * c.s + c.ox, iy * c.s + c.oy];
}

/** Scale of the current box against the design box (for the accuracy circle). */
export const boxScale = (w: number, h: number) => cover(w, h).s / DESIGN_COVER.s;

// 4. The map page fits one screen (owner, 2026-12-08: "no scrolling; the map fills its frame, a tapped station opens
//    a popup"). The map box takes whatever height is left; the picture is zoomed so the stations, the labels and the
//    car park (MAP_FOCUS) fill the box, up to MAX_ZOOM, and never less than what fills the box with the picture as
//    long as the stations alone (MAP_FOCUS_TIGHT) still fit. The stations of the west row are 12 m apart, so the
//    zoom is what keeps their markers from touching. `coverBottom` keeps the focus above something covering the
//    box's bottom (not used by the page any more; kept for callers).
type Rect = { x: number; y: number; w: number; h: number };
function around(points: [number, number][], m: { l: number; r: number; t: number; b: number }): Rect {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = Math.min(...xs) - m.l;
  const y = Math.min(...ys) - m.t;
  return { x, y, w: Math.max(...xs) + m.r - x, h: Math.max(...ys) + m.b - y };
}
const STATION_POINTS = STATION_IDS.map((id) => geoToDesign(STATION_GEO[id]));
/** the stations alone (marker radius around them, room for the ▼ over the top one): never cropped */
export const MAP_FOCUS_TIGHT = around(STATION_POINTS, { l: 18, r: 18, t: 34, b: 18 });
/** stations, labels (about 70 px wide), the west row's houses and the car park */
export const MAP_FOCUS = around([...STATION_POINTS, ...LANDMARKS.map((l): [number, number] => [l.x + 70, l.y + 22]), geoToDesign(PARKING_GEO), geoToDesign(WEST_ROW_GEO)], { l: 6, r: 18, t: 34, b: 18 });
/** the whole picture in design px */
export const ART_BOX = { x: DESIGN_COVER.ox, y: DESIGN_COVER.oy, w: MAP_IMAGE.w * DESIGN_COVER.s, h: MAP_IMAGE.h * DESIGN_COVER.s };
const MAX_ZOOM = 1.6;

export interface MapView {
  /** box px per design px */
  s: number;
  ox: number;
  oy: number;
}

/** offset on one axis; a picture shorter than the box is centred (`centre`) or put at the start (top) */
function place(len: number, from: number, room: number, s: number, focusAt: number, focusLen: number, artAt: number, artLen: number, centre: boolean): number {
  let o = from + (room - focusLen * s) / 2 - focusAt * s;
  if (artLen * s >= len) o = Math.min(-artAt * s, Math.max(len - (artAt + artLen) * s, o));
  else o = (centre ? (len - artLen * s) / 2 : 0) - artAt * s;
  // the focus stays in the free room
  return Math.min(from + room - (focusAt + focusLen) * s, Math.max(from - focusAt * s, o));
}

/** Zoom and offset of the picture in a w×h box whose bottom `coverBottom` px are covered. */
export function mapView(w: number, h: number, coverBottom = 0): MapView {
  const room = Math.max(1, h - coverBottom);
  const loose = Math.min(w / MAP_FOCUS.w, room / MAP_FOCUS.h, MAX_ZOOM);
  const tight = Math.min(w / MAP_FOCUS_TIGHT.w, room / MAP_FOCUS_TIGHT.h, MAX_ZOOM);
  const fill = Math.max(w / ART_BOX.w, h / ART_BOX.h);
  const s = Math.max(0.01, loose, Math.min(fill, tight));
  const f = s > loose + 1e-9 ? MAP_FOCUS_TIGHT : MAP_FOCUS;
  return {
    s,
    ox: place(w, 0, w, s, f.x, f.w, ART_BOX.x, ART_BOX.w, true),
    oy: place(h, 0, room, s, f.y, f.h, ART_BOX.y, ART_BOX.h, false),
  };
}

/** Station marker size at zoom s: 22 design px, 26–38 px on screen (the west row is 24 design px apart). */
export const markerSize = (s: number) => Math.round(Math.min(38, Math.max(26, 22 * s)));

/** Great-circle distance in metres. */
export function distanceM(a: GeoPoint, b: GeoPoint): number {
  const R = 6_371_000;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export interface Calibration {
  /** lat/lng → design-box px */
  toPx(p: GeoPoint): [number, number];
  /** design px per metre (for the accuracy circle) */
  pxPerM: number;
}
/** GPS → map: fixed by the picture's edges. */
export const MAP_CALIBRATION: Calibration = { toPx: geoToDesign, pxPerM: DESIGN_PX_PER_M };

/** Station name in the player's language (falls back to Thai, then any). */
export const pickText = (t: I18nText | undefined, lang: Lang) => t?.[lang] || t?.th || Object.values(t ?? {})[0] || '';

// ── design sample (?fixture=design only) ─────────────────────────────────────────────────────────
// The fixture stations stand at STATION_GEO and the map pretends the player is on the walkway from the car park,
// about 30 m from station 1.
export const DESIGN_SAMPLE_POSITION = { lat: 18.8869, lng: 98.86215, accuracy: 8 };
