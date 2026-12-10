// Where a failed station/sign call sends the player (docs/03 §8: every error is a StatusScreen page).
import { isApiError } from '@/api/client';
import { R } from '@/app/paths';

const ROUTE_FOR_CODE: Record<string, string> = {
  NO_SESSION: R.Login,
  STATION_CLOSED: R.ErrStationClosed,
  RUN_EXPIRED: R.ErrRunExpired,
  NO_RUN: R.ErrRunExpired,
  CHECKIN_EXPIRED: R.ErrCheckinExpired,
  REPLAY_LIMIT: R.ErrReplay,
  OFFLINE: R.ErrOffline,
  NOT_FOUND: R.ErrNotFound,
  HTTP_404: R.ErrNotFound,
  FIXTURE_MISSING: R.ErrNotFound,
};

/** route for an API error, or null when the page should just show its retry state */
export function routeForError(e: unknown): string | null {
  if (!isApiError(e)) return null;
  return ROUTE_FOR_CODE[e.code] ?? null;
}

/** "29:41" */
export function mmss(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
