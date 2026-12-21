// Phase 1 API hooks: auth (phone + PIN), players, orders + payment, groups, current run. Contract: shared/src/api.ts.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateOrderRequest,
  CreateOrderResponse,
  CreateUserRequest,
  CurrentRunResponse,
  GroupByCode,
  GroupView,
  JoinGroupResponse,
  Me,
  OrderView,
  PinRegisterRequest,
  PinSetRequest,
  PinVerifyRequest,
  PlayersResponse,
  SetMyPinRequest,
  TransferResponse,
  UpdateMeRequest,
  VerifyResponse,
} from '@bcq/shared';
import { api, isApiError } from './client';
import { becomePlayer } from './session';

const noAuthRetry = (n: number, e: unknown) => n < 2 && !isApiError(e);

// ── session ──
/** Signed-in player, or null (401 NO_SESSION is not an error here). */
export const useMe = () =>
  useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      try {
        return await api.get<Me>('/me');
      } catch (e) {
        if (isApiError(e, 'NO_SESSION')) return null;
        throw e;
      }
    },
    staleTime: 60_000,
    retry: noAuthRetry,
  });

export const useCurrentRun = (enabled = true, freshOnMount = false) =>
  useQuery({
    queryKey: ['run', 'current'],
    queryFn: async () => {
      try {
        return await api.get<CurrentRunResponse>('/me/run/current');
      } catch (e) {
        if (isApiError(e, 'NO_SESSION')) return { run: null, gp_balance: 0 } as CurrentRunResponse;
        throw e;
      }
    },
    enabled,
    staleTime: 15_000,
    refetchOnMount: freshOnMount ? 'always' : true,
  });

export const pinRegister = (body: PinRegisterRequest) => api.post<VerifyResponse>('/auth/pin/register', body);
export const pinVerify = (body: PinVerifyRequest) => api.post<VerifyResponse>('/auth/pin/verify', body);
export const pinSet = (body: PinSetRequest) => api.post<VerifyResponse>('/auth/pin/set', body);
export const setMyPin = (body: SetMyPinRequest) => api.post<void>('/me/pin', body);

export function useSelectPlayer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (player_id: number) => api.post<{ player: Me }>('/auth/select-player', { player_id }),
    onSuccess: (r) => becomePlayer(qc, r.player),
  });
}

export const usePlayersOfPhone = (enabled: boolean) =>
  useQuery({
    queryKey: ['auth', 'players'],
    queryFn: () => api.get<PlayersResponse>('/auth/players'),
    enabled,
    staleTime: 0,
    retry: noAuthRetry,
  });

export function useSwitchPlayer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (player_id: number) => api.post<{ player: Me }>('/auth/switch', { player_id }),
    onSuccess: (r) => becomePlayer(qc, r.player),
  });
}

export const requestTransfer = () => api.post<TransferResponse>('/auth/transfer', {});

export function useCreateUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateUserRequest) => api.post<{ player: Me }>('/users', body),
    onSuccess: (r) => becomePlayer(qc, r.player),
  });
}

export function useUpdateMe() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateMeRequest) => api.patch<Me>('/me', body),
    onSuccess: (me) => qc.setQueryData(['me'], me),
  });
}

export function useAckRenameNotice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ ok: true }>('/me/rename-notice/ack'),
    onMutate: async () => {
      await qc.cancelQueries({ queryKey: ['me'] });
      qc.setQueryData<Me | null>(['me'], (me) => (me ? { ...me, rename_notice: false } : me));
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<{ ok: true }>('/auth/logout'),
    onSuccess: () => becomePlayer(qc, null),
  });
}

// ── orders ──
export const createOrder = (body: CreateOrderRequest) => api.post<CreateOrderResponse>('/orders', body);

/** Polls the order every 2 s while it is pending (PromptPay / card return). */
export const useOrder = (id: number | null | undefined) =>
  useQuery({
    queryKey: ['order', id],
    queryFn: () => api.get<OrderView>(`/orders/${id}`),
    enabled: !!id,
    refetchInterval: (q) => (q.state.data?.status === 'pending' ? 2000 : false),
  });

// ── groups ──
export const groupByCode = (code: string) =>
  api.get<GroupByCode>(`/groups/by-code/${encodeURIComponent(code.toUpperCase())}`);
export const joinGroup = (groupId: number, code: string) =>
  api.post<JoinGroupResponse>(`/groups/${groupId}/join`, { code });

export function useJoinGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ groupId, code }: { groupId: number; code: string }) => joinGroup(groupId, code),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['run'], refetchType: 'none' }),
  });
}
export const useGroup = (id: number | null | undefined) =>
  useQuery({
    queryKey: ['group', id],
    queryFn: () => api.get<GroupView>(`/groups/${id}`),
    enabled: !!id,
    refetchInterval: 10_000,
  });
