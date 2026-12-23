// AdminShops hooks: shops, shop staff accounts, numbers of a date range, reward items (contract: the "back office"
// part of shared/src/api-rewards.ts). A change patches its own row in the list.
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminBillDiscount,
  AdminRewardCreate,
  AdminRewardPatch,
  AdminRewardRow,
  AdminShopCreate,
  AdminShopPatch,
  AdminShopRow,
  AdminShopsResponse,
  AdminShopsStats,
  AdminShopStaff,
  AdminShopStaffCreate,
  AdminShopStaffCreated,
  AdminShopStaffPatch,
  AdminTreeView,
  I18nText,
} from '@bcq/shared';
import { api, apiUrl } from './client';

export const ADMIN_SHOPS_KEY = ['admin', 'shops'] as const;
export const ADMIN_REWARDS_KEY = ['admin', 'rewards'] as const;
const BILL_DISCOUNT_KEY = ['admin', 'bill-discount'] as const;
const TREE_KEY = ['admin', 'tree'] as const;

const SHOP_LIST_KEY = [...ADMIN_SHOPS_KEY, 'list'] as const;
const rangeQs = ({ from, to }: { from: string; to: string }) => `?from=${from}&to=${to}`;

export const useAdminShops = () =>
  useQuery({ queryKey: SHOP_LIST_KEY, queryFn: () => api.get<AdminShopsResponse>('/admin/shops') });

export const useShopStats = (range: { from: string; to: string }) =>
  useQuery({
    queryKey: [...ADMIN_SHOPS_KEY, 'stats', range.from, range.to],
    queryFn: () => api.get<AdminShopsStats>(`/admin/shops/stats${rangeQs(range)}`),
    placeholderData: keepPreviousData,
  });

/** CSV download link of the report (UTF-8 BOM, Thai headers; the staff cookie goes along on the same origin). */
export const adminShopsCsvUrl = (range: { from: string; to: string }) =>
  apiUrl(`/admin/shops/report.csv${rangeQs(range)}`);

function useShopList() {
  const qc = useQueryClient();
  return (change: (shops: AdminShopRow[]) => AdminShopRow[]) => {
    qc.setQueryData<AdminShopsResponse>(SHOP_LIST_KEY, (old) => old && { ...old, shops: change(old.shops) });
    void qc.invalidateQueries({ queryKey: ['shops'] });
  };
}

export function useCreateShop() {
  const change = useShopList();
  return useMutation({
    mutationFn: (b: AdminShopCreate) => api.post<AdminShopRow>('/admin/shops', b),
    onSuccess: (row) => change((shops) => [...shops, row]),
  });
}

export function usePatchShop() {
  const change = useShopList();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: AdminShopPatch }) =>
      api.patch<AdminShopRow>(`/admin/shops/${id}`, patch),
    onSuccess: (row) => change((shops) => shops.map((s) => (s.id === row.id ? row : s))),
  });
}

export function useCreateShopStaff() {
  const change = useShopList();
  return useMutation({
    mutationFn: ({ shopId, body }: { shopId: number; body: AdminShopStaffCreate }) =>
      api.post<AdminShopStaffCreated>(`/admin/shops/${shopId}/staff`, body),
    onSuccess: ({ staff }) =>
      change((shops) => shops.map((s) => (s.id === staff.shop_id ? { ...s, staff: [...s.staff, staff] } : s))),
  });
}

export function usePatchShopStaff() {
  const change = useShopList();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: AdminShopStaffPatch }) =>
      api.patch<AdminShopStaff>(`/admin/shop-staff/${id}`, patch),
    onSuccess: (staff) =>
      change((shops) =>
        shops.map((s) =>
          s.id === staff.shop_id ? { ...s, staff: s.staff.map((a) => (a.id === staff.id ? staff : a)) } : s,
        ),
      ),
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

function useRewardList() {
  const qc = useQueryClient();
  return (change: (rows: AdminRewardRow[]) => AdminRewardRow[]) => {
    qc.setQueryData<AdminRewardRow[]>(ADMIN_REWARDS_KEY, (old) => old && change(old));
    void qc.invalidateQueries({ queryKey: ['rewards'] });
  };
}

const swap = (row: AdminRewardRow) => (rows: AdminRewardRow[]) => rows.map((r) => (r.id === row.id ? row : r));

export function useCreateReward() {
  const change = useRewardList();
  return useMutation({
    mutationFn: (b: AdminRewardCreate) => api.post<AdminRewardRow>('/admin/rewards', b),
    onSuccess: (row) => change((rows) => [...rows, row]),
  });
}

export function usePatchReward() {
  const change = useRewardList();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: AdminRewardPatch }) =>
      api.patch<AdminRewardRow>(`/admin/rewards/${id}`, patch),
    onSuccess: (row) => change(swap(row)),
  });
}

export function useDeleteReward() {
  const change = useRewardList();
  return useMutation({
    mutationFn: (id: number) => api.del<{ ok: true }>(`/admin/rewards/${id}`),
    onSuccess: (_ok, id) => change((rows) => rows.filter((r) => r.id !== id)),
  });
}

export function useUploadReward() {
  const change = useRewardList();
  return useMutation({
    mutationFn: ({ id, field, file }: { id: number; field: 'image' | 'file'; file: File }) => {
      const form = new FormData();
      form.append(field, file);
      return api.upload<AdminRewardRow>(`/admin/rewards/${id}/${field}`, form);
    },
    onSuccess: (row) => change(swap(row)),
  });
}

export function useRemoveRewardImage() {
  const change = useRewardList();
  return useMutation({
    mutationFn: (id: number) => api.del<AdminRewardRow>(`/admin/rewards/${id}/image`),
    onSuccess: (row) => change(swap(row)),
  });
}

export const useBillDiscount = () =>
  useQuery({ queryKey: BILL_DISCOUNT_KEY, queryFn: () => api.get<AdminBillDiscount>('/admin/bill-discount') });

export function useSetBillDiscount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => api.put<AdminBillDiscount>('/admin/bill-discount', { enabled }),
    onSuccess: (row) => {
      qc.setQueryData<AdminBillDiscount>(BILL_DISCOUNT_KEY, row);
      void qc.invalidateQueries({ queryKey: ['rewards'] });
    },
  });
}

export const useTree = () => useQuery({ queryKey: TREE_KEY, queryFn: () => api.get<AdminTreeView>('/admin/tree') });

export function useSetTree() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { enabled: boolean; pickup: I18nText }) => api.put<AdminTreeView>('/admin/tree', body),
    onSuccess: (view) => {
      qc.setQueryData<AdminTreeView>(TREE_KEY, view);
      void qc.invalidateQueries({ queryKey: ['rewards'] });
    },
  });
}
