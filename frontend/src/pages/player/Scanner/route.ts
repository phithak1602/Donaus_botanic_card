// Where a failed check-in goes (POST /checkins error codes, shared/src/api-walk.ts) + the router state
// the Scanner hands to /station/:id and /sign/:plantId.
import type { CheckinResponse } from '@bcq/shared';
import { isApiError } from '@/api/client';
import { R } from '@/app/paths';

/** location.state of /station/:id and /sign/:plantId after a scan */
export interface ScanState {
  checkin: CheckinResponse;
  chosen_station?: number;
}

const ROUTE: Record<string, string> = {
  QR_INVALID: R.ErrQR,
  REPLAY_LIMIT: R.ErrReplay,
  RUN_EXPIRED: R.ErrRunExpired,
  CHECKIN_EXPIRED: R.ErrCheckinExpired,
  OFFLINE: R.ErrOffline,
  NOT_FOUND: R.ErrNotFound,
  NO_RUN: R.Mode,
  NO_SESSION: R.Login,
};

const withStation = (path: string, stationId: number | null | undefined) => (stationId ? `${path}?station=${stationId}` : path);

export function locationErrorRoute(reason: 'denied' | 'unavailable', stationId?: number | null): string {
  return withStation(reason === 'denied' ? R.ErrLocationDenied : R.ErrLocationUnavailable, stationId);
}

/** Page for a check-in error; null = unknown error (stay on the scanner, show "try again"). */
export function checkinErrorRoute(e: unknown, stationId?: number | null): string | null {
  if (!isApiError(e)) return null;
  if (e.code === 'OUT_OF_ZONE') return withStation(R.ErrOutOfZone, stationId);
  if (e.code === 'LOCATION_REQUIRED') return locationErrorRoute('unavailable', stationId);
  if (e.code === 'STATION_CLOSED') {
    const nearest = (e.details as { nearest_open?: number | null } | undefined)?.nearest_open;
    return nearest ? `${R.ErrStationClosed}?nearest=${nearest}` : R.ErrStationClosed;
  }
  return ROUTE[e.code] ?? null;
}

/** 4-digit code of a duel-room link (<base>/duel/room?code=NNNN, DuelRoom's QR), else null. Plain digits stay a check-in code. */
export function duelRoomCode(text: string): string | null {
  try {
    const u = new URL(text.trim());
    const c = u.searchParams.get('code');
    return u.pathname.replace(/\/+$/, '').endsWith('/duel/room') && c && /^\d{4}$/.test(c) ? c : null;
  } catch {
    return null;
  }
}
