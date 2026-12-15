// Phase 2 API hooks: stations, check-in, station brief, plant signs, staff session + admin stations and explorer spots.
// Contract: shared/src/api-walk.ts.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminExploreSpot,
  AdminExploreSpotPatch,
  AdminExploreSpotsResponse,
  AdminStationPatch,
  AdminStationRow,
  CheckinRequest,
  CheckinResponse,
  MockStationQrResponse,
  QrPrintRow,
  SignView,
  StaffLoginRequest,
  StaffMe,
  StationBrief,
  StationView,
} from '@bcq/shared';
import { api, isApiError } from './client';

export const useStations = (enabled = true) =>
  useQuery({ queryKey: ['stations'], queryFn: () => api.get<StationView[]>('/stations'), staleTime: 5 * 60_000, enabled });

export const useStationBrief = (id: number | null | undefined) =>
  useQuery({ queryKey: ['brief', id], queryFn: () => api.get<StationBrief>(`/stations/${id}/brief`), enabled: !!id });

/** POST /checkins {qr}: refreshes the current run (station states, GP) and drops the scanned station's brief on success. */
export function useCheckin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string | CheckinRequest) => api.post<CheckinResponse>('/checkins', typeof body === 'string' ? { qr: body } : body),
    onSuccess: (r) => {
      if (r.kind === 'station') qc.removeQueries({ queryKey: ['brief', r.station_id], exact: true });
      return qc.invalidateQueries({ queryKey: ['run'] });
    },
  });
}

/** Station QR texts for the map's mock scan buttons (development and tests only); null on production (404). */
export const useMockStationQrs = (enabled = true) =>
  useQuery({
    queryKey: ['mock-station-qr'],
    queryFn: async () => {
      try {
        return await api.get<MockStationQrResponse>('/checkins/mock-qr');
      } catch (e) {
        if (isApiError(e, 'NOT_FOUND') || isApiError(e, 'NO_SESSION')) return null;
        throw e;
      }
    },
    enabled,
    retry: false,
    staleTime: 5 * 60_000,
  });

export const useSign = (plantId: number | null | undefined) =>
  useQuery({ queryKey: ['sign', plantId], queryFn: () => api.get<SignView>(`/signs/${plantId}`), enabled: !!plantId });

// ── staff ──
export const useStaffMe = () =>
  useQuery({
    queryKey: ['staff', 'me'],
    queryFn: async () => {
      try {
        return await api.get<StaffMe>('/admin/me');
      } catch (e) {
        if (isApiError(e, 'NO_SESSION')) return null;
        throw e;
      }
    },
    retry: false,
  });

export function useStaffLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: StaffLoginRequest) => api.post<StaffMe>('/admin/auth/login', b),
    onSuccess: (me) => qc.setQueryData(['staff', 'me'], me),
  });
}

export function useStaffLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ ok: true }>('/admin/auth/logout'),
    onSuccess: () => qc.setQueryData(['staff', 'me'], null),
  });
}

export const useAdminStations = () =>
  useQuery({ queryKey: ['admin', 'stations'], queryFn: () => api.get<AdminStationRow[]>('/admin/stations') });

export function usePatchStation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: AdminStationPatch }) => api.patch<AdminStationRow>(`/admin/stations/${id}`, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'stations'] });
      qc.invalidateQueries({ queryKey: ['stations'] });
    },
  });
}

/** GET /admin/explore-spots: the outdoor explorer spots (AdminStations ◇ rows). */
export const useAdminExploreSpots = () =>
  useQuery({ queryKey: ['admin', 'explore-spots'], queryFn: () => api.get<AdminExploreSpotsResponse>('/admin/explore-spots') });

export function usePatchExploreSpot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: AdminExploreSpotPatch }) => api.patch<AdminExploreSpot>(`/admin/explore-spots/${id}`, patch),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'explore-spots'] });
      qc.invalidateQueries({ queryKey: ['explore'] });
    },
  });
}

export function useRotateQr() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.post<{ ok: true }>(`/admin/stations/${id}/qr/rotate`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'qr-print'] }),
  });
}

/** POST /admin/stations/qr/rotate: new codes for every station now (printed signs stop working). */
export function useRotateAllQr() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ ok: true; rotated: number }>('/admin/stations/qr/rotate'),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'qr-print'] }),
  });
}

/** the fixed station codes (printed once, stuck at the stations) */
export const useQrPrint = () =>
  useQuery({
    queryKey: ['admin', 'qr-print'],
    queryFn: () => api.get<QrPrintRow[]>('/admin/stations/qr-print'),
  });
