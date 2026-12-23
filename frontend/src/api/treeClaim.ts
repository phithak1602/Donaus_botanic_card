import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TreeClaimView } from '@bcq/shared';
import { api, isApiError } from './client';

const path = (token: string) => `/trees/claim/${encodeURIComponent(token)}`;

const key = (token: string | undefined) => ['tree-claim', token] as const;

export const useTreeClaim = (token: string | undefined) =>
  useQuery({
    queryKey: key(token),
    queryFn: () => api.get<TreeClaimView>(path(token!)),
    enabled: !!token,
    retry: (n, e) => n < 2 && !(isApiError(e) && e.status >= 400 && e.status < 500) && !isApiError(e, 'OFFLINE'),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

export const claimOutcomeUnknown = (e: unknown) => !isApiError(e) || e.status === 0 || e.status >= 500;

export function useTreeClaimConfirm(token: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<TreeClaimView>(path(token!)),
    onError: (e) => {
      if (isApiError(e, 'REDEEM_USED') || claimOutcomeUnknown(e)) qc.invalidateQueries({ queryKey: key(token) });
    },
  });
}
