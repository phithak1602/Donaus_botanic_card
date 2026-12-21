import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminPinResetResponse,
  AdminPlayerLookup,
  AdminPlayersDeleteRequest,
  AdminPlayersDeleteResult,
  AdminPlayersPage,
  AdminPlayersScope,
  AdminPlayersSummary,
  AdminTempPinResult,
} from '@bcq/shared';
import { api } from './client';

export const ADMIN_PLAYERS_KEY = ['admin', 'players'] as const;
const PINS_KEY = ['admin', 'phone-pins'] as const;
const SUMMARY_KEY = [...ADMIN_PLAYERS_KEY, 'summary'] as const;

export const useAdminPlayers = (scope: AdminPlayersScope, q: string, page: number) =>
  useQuery({
    queryKey: [...ADMIN_PLAYERS_KEY, 'list', scope, q, page],
    queryFn: () => {
      const search = new URLSearchParams({ scope, ...(q ? { q } : null), page: String(page) });
      return api.get<AdminPlayersPage>(`/admin/players?${search}`);
    },
    placeholderData: (prev, query) => (query?.queryKey[3] === scope ? prev : undefined),
  });

export const usePlayersSummary = () =>
  useQuery({ queryKey: SUMMARY_KEY, queryFn: () => api.get<AdminPlayersSummary>('/admin/players/summary') });

export const usePhonePin = (phone: string | null) =>
  useQuery({
    queryKey: [...PINS_KEY, phone],
    queryFn: () => api.get<AdminPlayerLookup>(`/admin/phone-pins?phone=${encodeURIComponent(phone ?? '')}`),
    enabled: phone !== null,
    retry: false,
    staleTime: 0,
  });

export function useClearPin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (phone: string) => api.post<AdminPinResetResponse>('/admin/phone-pins/reset', { phone }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: PINS_KEY }),
  });
}

export function useTempPin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.post<AdminTempPinResult>(`/admin/players/${id}/temp-pin`),
    gcTime: 0,
    onSuccess: () => void qc.invalidateQueries({ queryKey: SUMMARY_KEY }),
  });
}

export function useDeletePlayers() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AdminPlayersDeleteRequest) => api.post<AdminPlayersDeleteResult>('/admin/players/delete', body),
    onSuccess: () => {
      for (const key of [ADMIN_PLAYERS_KEY, ['admin', 'review'], ['leaderboard']])
        void qc.invalidateQueries({ queryKey: key });
    },
  });
}
