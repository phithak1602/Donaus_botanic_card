// ExplorerAlert geofence (docs/02 row 70, 03 §1): Geolocation watchPosition → the nearest explorer spot (with
// coordinates) within its radius that the player has not played today → alert once per spot per browser session.
// ?explorer=<spotId> forces the alert open, only under ?visual=1 / ?fixture=design (visual tests); fixture mode
// uses the map's sample position (no browser prompt).
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ExploreSpot } from '@bcq/shared';
import { DEFAULT_SETTINGS } from '@bcq/shared';
import { FIXTURE_MODE, VISUAL_MODE } from '@/app/env';
import { useExploreSpots } from '@/api/explore';
import { useFixtures } from '@/api/client';
import { useDemoValue } from '@/demo/bridge';
import { DESIGN_SAMPLE_POSITION, distanceM, type GeoPoint } from '../MapScreen/mapGeo';
import { getPerms } from '../Permissions/perms';

const SEEN_KEY = 'bcq.explore.alerted';

export interface NearbySpot {
  spot: ExploreSpot;
  /** metres, null when the position is unknown (forced alert) */
  distance: number | null;
}

/** Radius of a spot (its own, else settings.explore_radius_m). */
export const spotRadius = (s: ExploreSpot, fallback = DEFAULT_SETTINGS.explore_radius_m) => (s.radius_m > 0 ? s.radius_m : fallback);

/** Can the alert open for this spot: has coordinates, plays left, not played today, not alerted this session. */
export const alertable = (s: ExploreSpot, seen: ReadonlySet<number>) =>
  s.lat != null && s.lng != null && s.plays_left > 0 && s.plays_today === 0 && !seen.has(s.id);

/** The nearest alertable spot within its radius of `pos`, or null (pure). */
export function nearbySpot(spots: ExploreSpot[] | undefined, pos: GeoPoint | null, seen: ReadonlySet<number>): NearbySpot | null {
  if (!spots || !pos) return null;
  let best: NearbySpot | null = null;
  for (const s of spots) {
    if (!alertable(s, seen)) continue;
    const d = distanceM(pos, { lat: s.lat!, lng: s.lng! });
    if (d > spotRadius(s)) continue;
    if (!best || d < best.distance!) best = { spot: s, distance: d };
  }
  return best;
}

function readSeen(): Set<number> {
  try {
    const v = JSON.parse(sessionStorage.getItem(SEEN_KEY) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'number') : []);
  } catch {
    return new Set();
  }
}
function markSeen(id: number) {
  try {
    const s = readSeen();
    s.add(id);
    sessionStorage.setItem(SEEN_KEY, JSON.stringify([...s]));
  } catch {
    /* storage off: the alert may come back once */
  }
}

/** ?explorer=<id> (visual / fixture only) */
function forcedSpotId(): number | null {
  if (!(VISUAL_MODE || FIXTURE_MODE) || typeof location === 'undefined') return null;
  const v = Number(new URLSearchParams(location.search).get('explorer'));
  return Number.isInteger(v) && v > 0 ? v : null;
}

function useWatchPosition(enabled: boolean): GeoPoint | null {
  const [pos, setPos] = useState<GeoPoint | null>(null);
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('geolocation' in navigator) || getPerms().location === 'off') return;
    const id = navigator.geolocation.watchPosition(
      (p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => undefined, // refused / no fix: no alert, the map works as before
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [enabled]);
  return pos;
}

/** The spot to alert about (null = nothing), and dismiss() for "ไว้ก่อน" / after opening. */
export function useExplorerProximity(): { alert: NearbySpot | null; dismiss(): void } {
  const fixture = useFixtures();
  const forced = useMemo(forcedSpotId, []);
  const spotsQ = useExploreSpots();
  const spots = spotsQ.data;
  const withCoords = !!spots?.some((s) => s.lat != null && s.lng != null && s.plays_left > 0);
  const watched = useWatchPosition(!fixture && forced == null && withCoords);
  const pos: GeoPoint | null = fixture ? DESIGN_SAMPLE_POSITION : watched;
  const [seen, setSeen] = useState<Set<number>>(readSeen);
  const [closed, setClosed] = useState(false);
  const [current, setCurrent] = useState<NearbySpot | null>(null);

  useEffect(() => {
    if (closed || current || !spots) return;
    if (forced != null) {
      const s = spots.find((x) => x.id === forced);
      if (s) setCurrent({ spot: s, distance: pos && s.lat != null && s.lng != null ? distanceM(pos, { lat: s.lat, lng: s.lng }) : null });
      return;
    }
    if (fixture) return; // the sample position must not pop alerts on other fixture pages (MapScreen visual test)
    const near = nearbySpot(spots, pos, seen);
    if (!near) return;
    markSeen(near.spot.id);
    setSeen(readSeen());
    setCurrent(near);
  }, [spots, pos, seen, closed, current, forced, fixture]);

  // demo mode only (demo/actions.ts "เดินถึงจุดสำรวจ"): the player walked into this spot now
  const demoNear = useDemoValue('explorer.near');
  useEffect(() => {
    const s = demoNear && spots?.find((x) => x.id === demoNear.id);
    if (!s) return;
    setClosed(false);
    setCurrent({ spot: s, distance: s.lat != null && s.lng != null ? Math.min(distanceM(pos ?? DESIGN_SAMPLE_POSITION, { lat: s.lat, lng: s.lng }), spotRadius(s) - 1) : null });
  }, [demoNear, spots]);

  const dismiss = useCallback(() => {
    setCurrent(null);
    if (forced != null) setClosed(true);
  }, [forced]);

  return { alert: current, dismiss };
}
