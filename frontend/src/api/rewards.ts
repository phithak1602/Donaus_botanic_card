// Phase 5a player hooks: GP history, rewards, shops, discount/item redemption QR. Contract: shared/src/api-rewards.ts.
// RedeemQR learns that the shop confirmed through Socket.IO (namespace /redemptions, cookie bcq_player); while the
// socket is not connected it polls GET /redemptions/:token every 2 s.
import { useEffect, useState } from 'react';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import {
  REDEMPTION_EVENT,
  REDEMPTION_NAMESPACE,
  REDEMPTION_WATCH,
  type CreateRedemptionRequest,
  type CreateRedemptionResponse,
  type LedgerPage,
  type RedemptionStatus,
  type RewardsResponse,
  type ShopView,
  type WallpaperRedemptionRequest,
  type WallpaperRedemptionResponse,
} from '@bcq/shared';
import { runtimeConfig } from '@/app/config';
import { currentLang } from '@/i18n';
import { api, useFixtures } from './client';

export type LedgerFilter = 'all' | 'in' | 'out';

const redemptionKey = (token: string) => ['redemption', token] as const;

export const useRewards = () =>
  useQuery({ queryKey: ['rewards'], queryFn: () => api.get<RewardsResponse>('/rewards') });

export const useShops = () =>
  useQuery({ queryKey: ['shops'], queryFn: () => api.get<ShopView[]>('/shops'), staleTime: 60_000 });

export const useGpLedger = (filter: LedgerFilter, limit = 30) =>
  useInfiniteQuery({
    // plant names come in the page language
    queryKey: ['gp-ledger', filter, currentLang()],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api.get<LedgerPage>(
        `/me/gp-ledger?filter=${filter}&limit=${limit}${pageParam ? `&cursor=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    getNextPageParam: (last) => last.next_cursor,
    // keep the previous tab's rows (and the balance header) on screen while the new filter loads
    placeholderData: keepPreviousData,
  });

/** Everything that shows a GP balance is stale once a QR is made, used or cancelled. */
function gpChanged(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['rewards'] });
  qc.invalidateQueries({ queryKey: ['gp-ledger'] });
  qc.invalidateQueries({ queryKey: ['me'] });
  qc.invalidateQueries({ queryKey: ['run'] });
}

/** POST /redemptions → the new QR (status seeded in the cache so RedeemQR shows it at once). */
export function useCreateRedemption() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateRedemptionRequest) => api.post<CreateRedemptionResponse>('/redemptions', body),
    onSuccess: (r) => {
      const status: RedemptionStatus = {
        token: r.token,
        short_code: r.short_code,
        status: 'issued',
        kind: r.kind,
        gp: r.gp,
        baht: r.baht,
        reward: r.reward,
        expires_at: r.expires_at,
        redeemed_at: null,
        shop: null,
        bill_amount: null,
      };
      qc.setQueryData(redemptionKey(r.token), status);
      qc.invalidateQueries({ queryKey: ['rewards'] });
    },
  });
}

export function useRedeemWallpaper() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: WallpaperRedemptionRequest) =>
      api.post<WallpaperRedemptionResponse>('/redemptions/wallpaper', body),
    onSettled: () => gpChanged(qc),
  });
}

export const wallpaperFile = (redemptionId: number) => api.blob(`/redemptions/${redemptionId}/file`);

export function useCancelRedemption(token: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<RedemptionStatus>(`/redemptions/${encodeURIComponent(token)}/cancel`),
    onSuccess: (s) => {
      qc.setQueryData(redemptionKey(token), s);
      gpChanged(qc);
    },
  });
}

/**
 * Status of one QR, kept fresh by Socket.IO (`redemption:update`, `redemption:watch` after each connect) and by
 * polling every 2 s whenever the socket is not connected. Polling stops once the QR is no longer issued.
 */
export function useRedemption(token: string | undefined) {
  const qc = useQueryClient();
  const [live, setLive] = useState(false);
  const fixtures = useFixtures();

  useEffect(() => {
    if (!token || fixtures) return;
    let stopped = false;
    let socket: import('socket.io-client').Socket | null = null;
    const put = (v: RedemptionStatus) => qc.setQueryData(redemptionKey(v.token), v);
    import('socket.io-client')
      .then(({ io }) => {
        if (stopped) return;
        const cfg = runtimeConfig();
        socket = io(cfg.socketUrl.replace(/\/$/, '') + REDEMPTION_NAMESPACE, {
          path: cfg.socketPath,
          withCredentials: true,
        });
        socket.on('connect', () => {
          setLive(true);
          socket?.emit(REDEMPTION_WATCH, { token }, (v: RedemptionStatus | { error: string }) => {
            if (v && !('error' in v)) put(v);
          });
        });
        socket.on('disconnect', () => setLive(false));
        socket.on('connect_error', () => setLive(false));
        socket.on(REDEMPTION_EVENT, (v: RedemptionStatus) => {
          if (v?.token === token) put(v);
          else gpChanged(qc);
        });
      })
      .catch(() => setLive(false));
    return () => {
      stopped = true;
      socket?.disconnect();
      setLive(false);
    };
  }, [token, qc, fixtures]);

  const q = useQuery({
    queryKey: redemptionKey(token ?? ''),
    queryFn: () => api.get<RedemptionStatus>(`/redemptions/${encodeURIComponent(token!)}`),
    enabled: !!token,
    retry: (n, e) => n < 2 && !(e as { status?: number })?.status,
    refetchInterval: (query) => (query.state.data?.status === 'issued' && !live ? 2000 : false),
    refetchIntervalInBackground: false,
  });

  // a status reached by polling also refreshes the balances
  const status = q.data?.status;
  useEffect(() => {
    if (status && status !== 'issued') gpChanged(qc);
  }, [status, qc]);

  return { ...q, live };
}
