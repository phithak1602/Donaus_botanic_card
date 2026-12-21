// AdminShops hooks: shops, shop staff accounts, discount report per shop, reward items (contract: the "back office"
// part of shared/src/api-rewards.ts). Every change refreshes the shop list; reward changes also the player rewards.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminRewardCreate,
  AdminRewardPatch,
  AdminRewardRow,
  AdminShopCreate,
  AdminShopPatch,
  AdminShopRow,
  AdminShopsResponse,
  AdminShopStaff,
  AdminShopStaffCreate,
  AdminShopStaffCreated,
  AdminShopStaffPatch,
} from '@bcq/shared';
import { api, apiUrl } from './client';

export const ADMIN_SHOPS_KEY = ['admin', 'shops'] as const;
export const ADMIN_REWARDS_KEY = ['admin', 'rewards'] as const;

/** GET /admin/shops?month= (default: this Bangkok month) */
export const useAdminShops = (month?: string) =>
  useQuery({
    queryKey: [...ADMIN_SHOPS_KEY, month ?? 'this'],
    queryFn: () => api.get<AdminShopsResponse>(`/admin/shops${month ? `?month=${encodeURIComponent(month)}` : ''}`),
  });

/** CSV download link of the report (UTF-8 BOM, Thai headers; the staff cookie goes along on the same origin). */
export const adminShopsCsvUrl = (month?: string) =>
  apiUrl(`/admin/shops/report.csv${month ? `?month=${encodeURIComponent(month)}` : ''}`);

function useInvalidate() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ADMIN_SHOPS_KEY });
    void qc.invalidateQueries({ queryKey: ['shops'] });
  };
}

export function useCreateShop() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: (b: AdminShopCreate) => api.post<AdminShopRow>('/admin/shops', b),
    onSuccess: done,
  });
}

export function usePatchShop() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: AdminShopPatch }) =>
      api.patch<AdminShopRow>(`/admin/shops/${id}`, patch),
    onSuccess: done,
  });
}

export function useCreateShopStaff() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({ shopId, body }: { shopId: number; body: AdminShopStaffCreate }) =>
      api.post<AdminShopStaffCreated>(`/admin/shops/${shopId}/staff`, body),
    onSuccess: done,
  });
}

export function usePatchShopStaff() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: AdminShopStaffPatch }) =>
      api.patch<AdminShopStaff>(`/admin/shop-staff/${id}`, patch),
    onSuccess: done,
  });
}

/** POST /admin/shop-staff/:id/password: a generated password (shown once) unless one is given. */
export const useResetShopStaffPassword = () =>
  useMutation({
    mutationFn: ({ id, password }: { id: number; password?: string }) =>
      api.post<{ password: string }>(`/admin/shop-staff/${id}/password`, password ? { password } : {}),
  });

// ── reward items ──

export const useAdminRewards = (enabled = true) =>
  useQuery({ queryKey: ADMIN_REWARDS_KEY, queryFn: () => api.get<AdminRewardRow[]>('/admin/rewards'), enabled });

function useInvalidateRewards() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ADMIN_REWARDS_KEY });
    void qc.invalidateQueries({ queryKey: ['rewards'] });
  };
}

export function useCreateReward() {
  const done = useInvalidateRewards();
  return useMutation({
    mutationFn: (b: AdminRewardCreate) => api.post<AdminRewardRow>('/admin/rewards', b),
    onSuccess: done,
  });
}

export function usePatchReward() {
  const done = useInvalidateRewards();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: AdminRewardPatch }) =>
      api.patch<AdminRewardRow>(`/admin/rewards/${id}`, patch),
    onSuccess: done,
  });
}

/** POST /admin/rewards/:id/image (multipart "image") or DELETE it (file = null). */
export function useRewardImage() {
  const done = useInvalidateRewards();
  return useMutation({
    mutationFn: ({ id, file }: { id: number; file: File | null }) => {
      if (!file) return api.del<AdminRewardRow>(`/admin/rewards/${id}/image`);
      const form = new FormData();
      form.append('image', file);
      return api.upload<AdminRewardRow>(`/admin/rewards/${id}/image`, form);
    },
    onSuccess: done,
  });
}
