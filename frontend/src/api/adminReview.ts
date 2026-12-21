// AdminReview hooks (contract: shared/src/api-admin-review.ts): flagged plays + reported names, decisions, and the
// pending counts (red number of the menu entry เรื่องที่ต้องตรวจ, read by AdminShell with useReviewCounts).
// A decision keeps its row in the waiting list (the page marks it as decided) and only makes that list stale, so rows
// never move under the cursor; the counts come from the answer.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminReviewCounts,
  AdminReviewDoneResponse,
  AdminReviewNameDecision,
  AdminReviewNameResult,
  AdminReviewNamesResponse,
  AdminReviewPlayDecision,
  AdminReviewPlayResult,
  AdminReviewPlaysResponse,
  AdminReviewSuggestion,
  AdminReviewSummary,
  ReviewNameKind,
  ReviewSuggestKind,
} from '@bcq/shared';
import { api } from './client';

export const ADMIN_REVIEW_KEY = ['admin', 'review'] as const;
const COUNTS_KEY = [...ADMIN_REVIEW_KEY, 'counts'] as const;
const LISTS = ['plays', 'names'] as const;

/** GET /admin/review/counts */
export const useReviewCounts = (keepFresh = false) =>
  useQuery({
    queryKey: COUNTS_KEY,
    queryFn: () => api.get<AdminReviewCounts>('/admin/review/counts'),
    refetchInterval: keepFresh ? 120_000 : false,
    retry: false,
  });

export const useReviewSummary = () =>
  useQuery({
    queryKey: [...ADMIN_REVIEW_KEY, 'summary'],
    queryFn: () => api.get<AdminReviewSummary>('/admin/review/summary'),
  });

export const useReviewPlays = (page: number, enabled: boolean) =>
  useQuery({
    queryKey: [...ADMIN_REVIEW_KEY, 'plays', page],
    queryFn: () => api.get<AdminReviewPlaysResponse>(`/admin/review/plays?page=${page}`),
    enabled,
  });

export const useReviewNames = (page: number, enabled: boolean) =>
  useQuery({
    queryKey: [...ADMIN_REVIEW_KEY, 'names', page],
    queryFn: () => api.get<AdminReviewNamesResponse>(`/admin/review/names?page=${page}`),
    enabled,
  });

export const useReviewDone = (page: number, enabled: boolean) =>
  useQuery({
    queryKey: [...ADMIN_REVIEW_KEY, 'done', page],
    queryFn: () => api.get<AdminReviewDoneResponse>(`/admin/review/done?page=${page}`),
    enabled,
  });

export const useSuggestName = (kind: ReviewSuggestKind) =>
  useQuery({
    queryKey: [...ADMIN_REVIEW_KEY, 'suggest', kind],
    queryFn: () => api.get<AdminReviewSuggestion>(`/admin/review/names/suggest?kind=${kind}`),
    gcTime: 0,
    staleTime: Infinity,
  });

function useAfterDecision() {
  const qc = useQueryClient();
  return (counts: AdminReviewCounts) => {
    qc.setQueryData(COUNTS_KEY, counts);
    for (const list of LISTS) void qc.invalidateQueries({ queryKey: [...ADMIN_REVIEW_KEY, list], refetchType: 'none' });
    for (const key of [[...ADMIN_REVIEW_KEY, 'summary'], [...ADMIN_REVIEW_KEY, 'done'], ['leaderboard']])
      void qc.invalidateQueries({ queryKey: key });
  };
}

export function useReloadWaiting() {
  const qc = useQueryClient();
  return () => {
    for (const list of LISTS) void qc.invalidateQueries({ queryKey: [...ADMIN_REVIEW_KEY, list] });
  };
}

/** POST /admin/review/plays/:id */
export function useDecidePlay() {
  const after = useAfterDecision();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: AdminReviewPlayDecision }) =>
      api.post<AdminReviewPlayResult>(`/admin/review/plays/${id}`, body),
    onSuccess: (r) => after(r.counts),
  });
}

/** POST /admin/review/names/:kind/:id */
export function useDecideName() {
  const after = useAfterDecision();
  return useMutation({
    mutationFn: ({ kind, id, body }: { kind: ReviewNameKind; id: number; body: AdminReviewNameDecision }) =>
      api.post<AdminReviewNameResult>(`/admin/review/names/${kind}/${id}`, body),
    onSuccess: (r) => after(r.counts),
  });
}
