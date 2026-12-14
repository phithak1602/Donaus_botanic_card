// Explorer (แว่นขยาย, between stations) API hooks. Contract: shared/src/api-explore.ts.
// GET /explore/spots (ExplorerAlert geofence + ExplorerAR) · POST /explore/:spotId/plays (online, or the offline
// queue with the same client_play_id: OfflineSync sends it to the same path later).
import { useQuery } from '@tanstack/react-query';
import type { ExplorePlayRequest, ExplorePlayResponse, ExploreSpot } from '@bcq/shared';
import { api, isApiError } from './client';
import { enqueuePlay, newClientId } from '@/offline/queue';

export const exploreKeys = { spots: ['explore', 'spots'] as const };

export const useExploreSpots = (enabled = true) =>
  useQuery({
    queryKey: exploreKeys.spots,
    queryFn: () => api.get<ExploreSpot[]>('/explore/spots'),
    enabled,
    staleTime: 60_000,
    retry: (n, e) => n < 2 && !isApiError(e, 'NO_SESSION'),
  });

export const explorePlayPath = (spotId: number) => `/explore/${spotId}/plays`;

export type ExploreSubmitOutcome =
  | { kind: 'sent'; result: ExplorePlayResponse }
  /** no network: saved in IndexedDB, sent by OfflineSync when back online (follow it with useQueuedPlay) */
  | { kind: 'queued'; clientPlayId: string };

/**
 * Sends a finished explorer game. Offline (or the server unreachable / 5xx) → the offline queue under the same
 * client_play_id, so a retry never counts twice. Business errors (TOO_FAR, GPS_REQUIRED, REPLAY_LIMIT …) are thrown.
 */
export async function submitExplorePlay(
  spotId: number,
  body: Omit<ExplorePlayRequest, 'client_play_id'> & { client_play_id?: string },
): Promise<ExploreSubmitOutcome> {
  const client_play_id = body.client_play_id ?? newClientId();
  const full: ExplorePlayRequest = { ...body, client_play_id };
  const path = explorePlayPath(spotId);
  const queue = async (): Promise<ExploreSubmitOutcome> => {
    await enqueuePlay(path, full as unknown as Record<string, unknown>, client_play_id);
    return { kind: 'queued', clientPlayId: client_play_id };
  };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return queue();
  try {
    return { kind: 'sent', result: await api.post<ExplorePlayResponse>(path, full) };
  } catch (e) {
    if (isApiError(e, 'OFFLINE') || (isApiError(e) && e.status >= 500)) return queue();
    throw e;
  }
}

export interface DevicePosition {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
}
export const NO_POSITION: DevicePosition = { lat: null, lng: null, accuracy: null };

/** One position fix (Geolocation getCurrentPosition); refused / timeout / unsupported → null values. */
export function currentPosition(timeoutMs = 8000): Promise<DevicePosition> {
  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return Promise.resolve(NO_POSITION);
  return new Promise((resolve) => {
    let done = false;
    const end = (p: DevicePosition) => {
      if (done) return;
      done = true;
      resolve(p);
    };
    const guard = setTimeout(() => end(NO_POSITION), timeoutMs + 500);
    try {
      navigator.geolocation.getCurrentPosition(
        (p) => {
          clearTimeout(guard);
          end({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : null });
        },
        () => {
          clearTimeout(guard);
          end(NO_POSITION);
        },
        { enableHighAccuracy: true, maximumAge: 15_000, timeout: timeoutMs },
      );
    } catch {
      clearTimeout(guard);
      end(NO_POSITION);
    }
  });
}
