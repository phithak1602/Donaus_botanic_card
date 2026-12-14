// Player position for the map (Geolocation watchPosition). Refused / unavailable = no dot, the map still works.
// ?fixture=design: the design's sample position (mapGeo.DESIGN_SAMPLE_POSITION), no browser prompt.
import { useEffect, useState } from 'react';
import { useFixtures } from '@/api/client';
import { getPerms } from '../Permissions/perms';
import { DESIGN_SAMPLE_POSITION } from './mapGeo';

export interface GeoFix {
  lat: number;
  lng: number;
  /** metres (68 % radius) */
  accuracy: number;
}
export type GeoState = 'pending' | 'ok' | 'denied' | 'unavailable';

export function useGeo(): { pos: GeoFix | null; state: GeoState } {
  const fixture = useFixtures();
  const [pos, setPos] = useState<GeoFix | null>(fixture ? DESIGN_SAMPLE_POSITION : null);
  const [state, setState] = useState<GeoState>(fixture ? 'ok' : 'pending');

  useEffect(() => {
    if (fixture) return;
    if (!('geolocation' in navigator) || getPerms().location === 'off') {
      setState('unavailable');
      return;
    }
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
        setState('ok');
      },
      (e) => {
        if (e.code === e.PERMISSION_DENIED) {
          setPos(null);
          setState('denied');
        } else setState((s) => (s === 'ok' ? s : 'unavailable')); // timeout / no fix: keep the last fix
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [fixture]);

  return { pos, state };
}
