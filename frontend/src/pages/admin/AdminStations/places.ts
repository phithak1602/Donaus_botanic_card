import { latLngText, readLatLng } from '@bcq/shared';
import type { AdminExploreSpot, AdminStationRow, LatLng, LatLngProblem } from '@bcq/shared';
import { isLens } from '../_shared/ui';

export const RADIUS_M = { min: 5, max: 1000 } as const;

export interface Place {
  key: string;
  id: number;
  kind: 'station' | 'spot';
  name: string;
  point: LatLng | null;
  radius: number | null;
}

export interface PlaceDraft {
  text?: string;
  radius?: string;
}

export type PlaceDrafts = Record<string, PlaceDraft>;

export interface PlacePatch {
  lat?: number | null;
  lng?: number | null;
  radius_m?: number;
}

export interface PlaceState {
  text: string;
  radiusText: string;
  status: { tone: 'ok' | 'danger'; label: string; help: string };
  badPoint: boolean;
  badRadius: boolean;
  patch: PlacePatch | null;
}

const HELP: Record<Exclude<LatLngProblem, 'empty'>, string> = {
  swapped: 'สลับเลขสองตัวกัน',
  outside: 'จุดนี้อยู่นอกประเทศไทย',
  single: 'ต้องมีตัวเลขสองตัว',
  short_link: 'ลิงก์ย่อใช้ไม่ได้',
  unreadable: 'ต้องเป็นตัวเลขสองตัว',
};

const pointOf = (r: { lat: number | null; lng: number | null }): LatLng | null =>
  r.lat == null || r.lng == null ? null : { lat: r.lat, lng: r.lng };

export function placesOf(stations: AdminStationRow[], spots: AdminExploreSpot[]): Place[] {
  return [
    ...spots.map((s): Place => ({
      key: `spot-${s.id}`,
      id: s.id,
      kind: 'spot',
      name: s.plant.name_th,
      point: pointOf(s),
      radius: s.radius_m,
    })),
    ...stations
      .filter((r) => !isLens(r))
      .map((r): Place => ({
        key: `station-${r.id}`,
        id: r.id,
        kind: 'station',
        name: `${r.id} ${r.name.th ?? ''}`.trim(),
        point: pointOf(r),
        radius: null,
      })),
  ];
}

export const missingFirst = (places: Place[]): string[] =>
  [...places.filter((p) => !p.point), ...places.filter((p) => p.point)].map((p) => p.key);

function parseRadius(text: string): number | null {
  const t = text.trim();
  if (!/^\d{1,4}$/.test(t)) return null;
  const v = Number(t);
  return v >= RADIUS_M.min && v <= RADIUS_M.max ? v : null;
}

export function placeState(place: Place, draft: PlaceDraft = {}): PlaceState {
  const text = draft.text ?? (place.point ? latLngText(place.point) : '');
  const radiusText = draft.radius ?? (place.radius == null ? '' : String(place.radius));
  const untouched = draft.text === undefined || (!!place.point && draft.text === latLngText(place.point));
  const read = untouched ? { point: place.point, problem: null } : readLatLng(text);
  const radius = place.radius == null ? null : parseRadius(radiusText);
  const help = read.problem === null || read.problem === 'empty' ? '' : HELP[read.problem];
  const badPoint = help !== '';
  const badRadius = place.radius != null && radius == null;
  const patch: PlacePatch = {};
  if (!badPoint && (read.point?.lat !== place.point?.lat || read.point?.lng !== place.point?.lng)) {
    patch.lat = read.point?.lat ?? null;
    patch.lng = read.point?.lng ?? null;
  }
  if (radius != null && radius !== place.radius) patch.radius_m = radius;
  let status: PlaceState['status'];
  if (badPoint) status = { tone: 'danger', label: 'อ่านพิกัดไม่ได้', help };
  else if (badRadius)
    status = { tone: 'danger', label: 'รัศมีใช้ไม่ได้', help: `ใส่ ${RADIUS_M.min} ถึง ${RADIUS_M.max} เมตร` };
  else if (read.point) status = { tone: 'ok', label: 'ครบ', help: '' };
  else status = { tone: 'danger', label: 'ยังไม่มีพิกัด', help: '' };
  return { text, radiusText, status, badPoint, badRadius, patch: Object.keys(patch).length ? patch : null };
}

export const isTouched = (state: PlaceState): boolean => !!state.patch || state.badPoint || state.badRadius;

export function tidyText(text: string): string {
  const { point } = readLatLng(text);
  return point ? latLngText(point) : text;
}
