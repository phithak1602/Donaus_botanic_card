// AdminDashboard / AdminFinance / AdminSettings hooks (contract: shared/src/api-admin-finance.ts) + the "printed"
// call of AdminQRPrint (the qr_print audit row is written when a sheet is printed, not when the codes are viewed).
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminCsvType,
  AdminDashboard,
  AdminGpAdjustRequest,
  AdminGpAdjustResult,
  AdminInvoicePaidRequest,
  AdminOrderDetail,
  AdminOrdersPage,
  AdminPlayerDetail,
  AdminPlayerSearch,
  AdminRefundCandidate,
  AdminRefundRequest,
  AdminRefundResult,
  AdminRefundsPage,
  AdminReportedName,
  AdminReviewCounts,
  AdminSettingsHistory,
  AdminSettingsResponse,
  AdminSettingsUpdate,
  AdminTodayPlayers,
  FinanceRange,
  FinanceSummary,
  OrderFilter,
} from '@bcq/shared';
import { api, apiUrl } from './client';

const qs = (o: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v != null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

// ── dashboard ──

export const useAdminDashboard = () =>
  useQuery({
    queryKey: ['admin', 'dashboard'],
    queryFn: () => api.get<AdminDashboard>('/admin/dashboard'),
    refetchInterval: 60_000,
  });

/** Pending review items (badge of "ตรวจสอบ"): GET /admin/review/counts of AdminReview. */
export const useReviewBadge = () => {
  const q = useQuery({
    queryKey: ['admin', 'review', 'counts'],
    queryFn: () => api.get<AdminReviewCounts>('/admin/review/counts'),
    refetchInterval: 120_000,
    retry: false,
  });
  return q.data ? q.data.plays + q.data.names : undefined;
};

export const useTodayPlayers = () =>
  useInfiniteQuery({
    queryKey: ['admin', 'today-players'],
    queryFn: ({ pageParam }) =>
      api.get<AdminTodayPlayers>(`/admin/today-players${qs({ limit: 20, before: pageParam })}`),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.next ?? undefined,
  });

// ── finance ──

const FIN = ['admin', 'finance'] as const;

export const useFinanceSummary = (r: Partial<FinanceRange>) =>
  useQuery({
    queryKey: [...FIN, 'summary', r.from, r.to],
    queryFn: () => api.get<FinanceSummary>(`/admin/finance/summary${qs({ ...r })}`),
  });

export const useAdminOrders = (p: Partial<FinanceRange> & { status?: OrderFilter; q?: string; page?: number }) =>
  useQuery({
    queryKey: [...FIN, 'orders', p.from, p.to, p.status ?? 'all', p.q ?? '', p.page ?? 1],
    queryFn: () => api.get<AdminOrdersPage>(`/admin/orders${qs({ ...p })}`),
    placeholderData: (prev) => prev,
  });

export const useAdminOrder = (id: number | null) =>
  useQuery({
    queryKey: [...FIN, 'order', id],
    queryFn: () => api.get<AdminOrderDetail>(`/admin/orders/${id}`),
    enabled: id != null,
  });

export const useAdminRefunds = (r: Partial<FinanceRange>, enabled = true) =>
  useQuery({
    queryKey: [...FIN, 'refunds', r.from, r.to],
    queryFn: () => api.get<AdminRefundsPage>(`/admin/refunds${qs({ ...r })}`),
    enabled,
  });

export const useRefundCandidates = (enabled = true) =>
  useQuery({
    queryKey: [...FIN, 'candidates'],
    queryFn: () => api.get<AdminRefundCandidate[]>('/admin/refunds/candidates'),
    enabled,
  });

export const useReportedNames = () =>
  useQuery({
    queryKey: ['admin', 'names', 'reported'],
    queryFn: () => api.get<AdminReportedName[]>('/admin/names/reported'),
  });

function useFinanceDone() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: FIN });
    void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    void qc.invalidateQueries({ queryKey: ['admin', 'player'] });
  };
}

export function useRefund() {
  const done = useFinanceDone();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: AdminRefundRequest & { reference?: string } }) =>
      api.post<AdminRefundResult>(`/admin/orders/${id}/refund`, body),
    onSuccess: done,
  });
}

export function useInvoicePaid() {
  const done = useFinanceDone();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: AdminInvoicePaidRequest }) =>
      api.post<AdminOrderDetail>(`/admin/orders/${id}/invoice-paid`, body),
    onSuccess: done,
  });
}

export const csvUrl = (type: AdminCsvType, r: Partial<FinanceRange>) =>
  apiUrl(`/admin/export/${type}.csv${qs({ ...r })}`);

// ── players ──

export const usePlayerSearch = (q: string) =>
  useQuery({
    queryKey: ['admin', 'player', 'search', q],
    queryFn: () => api.get<AdminPlayerSearch>(`/admin/players${qs({ q })}`),
    enabled: q.trim().length >= 2,
    placeholderData: (prev) => prev,
  });

export const useAdminPlayer = (id: number | null) =>
  useQuery({
    queryKey: ['admin', 'player', id],
    queryFn: () => api.get<AdminPlayerDetail>(`/admin/players/${id}`),
    enabled: id != null,
  });

export function useGpAdjust() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: AdminGpAdjustRequest }) =>
      api.post<AdminGpAdjustResult>(`/admin/players/${id}/gp-adjust`, body),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['admin', 'player'] }),
  });
}

// ── settings ──

const SET = ['admin', 'settings'] as const;

export const useAdminSettings = () =>
  useQuery({ queryKey: SET, queryFn: () => api.get<AdminSettingsResponse>('/admin/settings') });

export const useSettingsHistory = (page = 1, key?: string) =>
  useQuery({
    queryKey: [...SET, 'history', key ?? '', page],
    queryFn: () => api.get<AdminSettingsHistory>(`/admin/settings/history${qs({ key, page, per_page: 20 })}`),
    placeholderData: (prev) => prev,
  });

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: AdminSettingsUpdate) => api.put<AdminSettingsResponse>('/admin/settings', b),
    onSuccess: (data) => {
      qc.setQueryData(SET, data);
      void qc.invalidateQueries({ queryKey: [...SET, 'history'] });
      void qc.invalidateQueries({ queryKey: ['settings'] });
    },
  });
}

// ── AdminQRPrint ──

/** POST /admin/stations/qr-print/printed: audit row "qr_print" when the sheet is printed. */
export const useQrPrinted = () =>
  useMutation({ mutationFn: () => api.post<{ ok: true }>('/admin/stations/qr-print/printed', {}) });
