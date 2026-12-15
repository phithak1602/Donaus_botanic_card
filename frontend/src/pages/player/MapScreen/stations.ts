// Station markers of the map: state per station from the current run + the nearest station still to visit.
import type { RunStationProgress, StationState, StationView } from '@bcq/shared';
import { distanceM, type GeoPoint } from './mapGeo';

export interface MapStation {
  id: number;
  view: StationView | null;
  state: StationState;
  /** closed by staff (stations.active = false) */
  closed: boolean;
}

/** All 10 stations (ids 1–10) with their run state; a station missing from the API shows as locked. */
export function mapStations(views: StationView[] | undefined, progress: RunStationProgress[] | undefined, ids: number[]): MapStation[] {
  return ids.map((id) => {
    const view = views?.find((s) => s.id === id) ?? null;
    const p = progress?.find((x) => x.station_id === id);
    return { id, view, state: p?.state ?? 'locked', closed: view ? !view.active : false };
  });
}

export const isDone = (s: StationState) => s === 'passed' || s === 'perfect';
/** Tapping the marker opens the station page (checked in, or played before); otherwise the player scans first. */
export const canOpen = (s: MapStation) => !s.closed && (s.state === 'ready' || isDone(s.state));

/**
 * Nearest open station to the player: open stations not yet passed first (where to go next);
 * when every open station is passed, the nearest open one (replays). Stations without lat/lng are skipped.
 */
export function nearestStation(list: MapStation[], pos: GeoPoint | null): { id: number; distance: number } | null {
  if (!pos) return null;
  const located = list.filter((s) => !s.closed && s.view?.lat != null && s.view?.lng != null);
  const todo = located.filter((s) => !isDone(s.state));
  const pool = todo.length ? todo : located;
  let best: { id: number; distance: number } | null = null;
  for (const s of pool) {
    const d = distanceM(pos, { lat: s.view!.lat!, lng: s.view!.lng! });
    if (!best || d < best.distance) best = { id: s.id, distance: d };
  }
  return best;
}

export const ARRIVE_M = 20;

export function arrivedStation(list: MapStation[], pos: (GeoPoint & { accuracy?: number }) | null, radius = ARRIVE_M): number | null {
  if (!pos) return null;
  const slack = Math.min(Math.max(pos.accuracy ?? 0, 0), radius);
  let best: { id: number; d: number } | null = null;
  for (const s of list) {
    if (s.closed || s.state !== 'locked' || s.view?.lat == null || s.view?.lng == null) continue;
    const d = distanceM(pos, { lat: s.view.lat, lng: s.view.lng });
    if (d - slack <= radius && (!best || d < best.d)) best = { id: s.id, d };
  }
  return best?.id ?? null;
}

/** Without a position: the first open station not yet passed (lowest number), for the card under the map. */
export function nextStation(list: MapStation[]): MapStation | null {
  return list.find((s) => !s.closed && !isDone(s.state)) ?? list.find((s) => !s.closed) ?? null;
}

/** Distance for display: under 1 km rounded to 10 m, else km with one decimal. */
export function roundDistance(m: number): { unit: 'm'; value: number } | { unit: 'km'; value: number } {
  if (m < 995) return { unit: 'm', value: Math.max(10, Math.round(m / 10) * 10) };
  return { unit: 'km', value: Math.round(m / 100) / 10 };
}
