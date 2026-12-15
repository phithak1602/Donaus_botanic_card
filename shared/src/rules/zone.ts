export interface PlayZone {
  enabled: boolean;
  south: number;
  west: number;
  north: number;
  east: number;
  margin_m: number;
}

export interface ZoneFix {
  lat: number;
  lng: number;
  accuracy: number | null;
}

export const ZONE_ACCURACY_CAP_M = 100;

const M_PER_DEG_LAT = 111_320;

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

export function validPlayZone(raw: unknown): PlayZone | null {
  if (!raw || typeof raw !== "object") return null;
  const z = raw as Record<string, unknown>;
  const { south, west, north, east, margin_m } = z;
  if (!finite(south) || !finite(west) || !finite(north) || !finite(east)) return null;
  if (south > north || west > east) return null;
  return {
    enabled: z.enabled === true,
    south,
    west,
    north,
    east,
    margin_m: finite(margin_m) && margin_m >= 0 ? margin_m : 0,
  };
}

export function metresOutsideZone(zone: Pick<PlayZone, "south" | "west" | "north" | "east">, p: { lat: number; lng: number }): number {
  const midLat = (zone.south + zone.north) / 2;
  const mPerDegLng = M_PER_DEG_LAT * Math.cos((midLat * Math.PI) / 180);
  const dLat = p.lat < zone.south ? zone.south - p.lat : p.lat > zone.north ? p.lat - zone.north : 0;
  const dLng = p.lng < zone.west ? zone.west - p.lng : p.lng > zone.east ? p.lng - zone.east : 0;
  return Math.hypot(dLat * M_PER_DEG_LAT, dLng * mPerDegLng);
}

export function zoneAllowanceM(zone: Pick<PlayZone, "margin_m">, accuracy: number | null): number {
  const acc = finite(accuracy) && accuracy > 0 ? Math.min(accuracy, ZONE_ACCURACY_CAP_M) : 0;
  return Math.max(0, zone.margin_m) + acc;
}

export function inPlayZone(zone: PlayZone, fix: ZoneFix): boolean {
  if (!finite(fix.lat) || !finite(fix.lng)) return false;
  if (Math.abs(fix.lat) > 90 || Math.abs(fix.lng) > 180) return false;
  return metresOutsideZone(zone, fix) <= zoneAllowanceM(zone, fix.accuracy);
}
