// Shop app API hooks (/api/shop/*, cookie bcq_shop): session, redemption lookup + confirm, day history.
// Contract: shared/src/api-rewards.ts ("shop app"). Pages: frontend/src/pages/shop/*.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ShopConfirmRequest,
  ShopConfirmResponse,
  ShopHistoryResponse,
  ShopLoginRequest,
  ShopMe,
  ShopRedemptionView,
} from '@bcq/shared';
import { api, apiUrl, isApiError } from './client';

const ME = ['shop', 'me'] as const;

/** null = not signed in (401 NO_SESSION); an error = server/network problem (the guard offers a retry). */
export const useShopMe = () =>
  useQuery({
    queryKey: ME,
    queryFn: async () => {
      try {
        return await api.get<ShopMe>('/shop/me');
      } catch (e) {
        if (isApiError(e) && (e.code === 'NO_SESSION' || e.status === 401)) return null;
        throw e;
      }
    },
    retry: false,
    staleTime: 5 * 60_000,
  });

export function useShopLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: ShopLoginRequest) => api.post<ShopMe>('/shop/auth/login', b),
    onSuccess: (me) => qc.setQueryData(ME, me),
  });
}

export function useShopLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ ok: true }>('/shop/auth/logout'),
    onSettled: () => {
      qc.setQueryData(ME, null);
      qc.removeQueries({ queryKey: ['shop', 'history'] });
      qc.removeQueries({ queryKey: ['shop', 'redemption'] });
    },
  });
}

/** 4xx answers are final (QR used / expired / not found, no session): no retries. */
const retry4xx = (n: number, e: unknown) => n < 2 && !(isApiError(e) && e.status >= 400 && e.status < 500) && !isApiError(e, 'OFFLINE');

/** GET /shop/redemptions/:token — full token (QR) or the 8-character short code typed by hand. */
export const useShopRedemption = (token: string | undefined) =>
  useQuery({
    queryKey: ['shop', 'redemption', token],
    queryFn: () => api.get<ShopRedemptionView>(`/shop/redemptions/${encodeURIComponent(token!)}`),
    enabled: !!token,
    retry: retry4xx,
    staleTime: 0,
    gcTime: 0,
  });

export function useShopConfirm() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ token, body }: { token: string; body: ShopConfirmRequest }) =>
      api.post<ShopConfirmResponse>(`/shop/redemptions/${encodeURIComponent(token)}/confirm`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['shop', 'history'] }),
  });
}

/** GET /shop/history?date=YYYY-MM-DD (Bangkok day; undefined = today on the server). */
export const useShopHistory = (date?: string) =>
  useQuery({
    queryKey: ['shop', 'history', date ?? 'today'],
    queryFn: () => api.get<ShopHistoryResponse>(`/shop/history${date ? `?date=${date}` : ''}`),
    retry: retry4xx,
    staleTime: 10_000,
    refetchInterval: 60_000,
  });

/** CSV download link of a day (UTF-8 BOM, Thai headers; the cookie goes along on the same origin). */
export const shopHistoryCsvUrl = (date: string) => apiUrl(`/shop/history.csv?date=${encodeURIComponent(date)}`);
