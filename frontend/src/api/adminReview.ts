// AdminReview hooks (contract: shared/src/api-admin-review.ts): flagged plays + reported names, decisions, and the
// pending counts (red number of the menu entry เรื่องที่ต้องตรวจ, read by AdminShell with useReviewCounts).
// A decision keeps its row in the pending list marked as decided (design: "✓ … แล้ว" until the next load), takes
// the counts from the answer, refreshes the history and the player-facing leaderboard.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminReviewCounts,
  AdminReviewNameDecision,
  AdminReviewNameResult,
  AdminReviewNamesResponse,
  AdminReviewPlayDecision,
  AdminReviewPlayResult,
  AdminReviewPlaysResponse,
  ReviewListStatus,
  ReviewNameKind,
} from '@bcq/shared';
import { api } from './client';

export const ADMIN_REVIEW_KEY = ['admin', 'review'] as const;
const COUNTS_KEY = [...ADMIN_REVIEW_KEY, 'counts'] as const;
const playsKey = (status: ReviewListStatus, page: number) => [...ADMIN_REVIEW_KEY, 'plays', status, page] as const;
const namesKey = (status: ReviewListStatus, page: number) => [...ADMIN_REVIEW_KEY, 'names', status, page] as const;

const qs = (status: ReviewListStatus, page: number) => `?status=${status}&page=${page}`;

/** GET /admin/review/counts */
export const useReviewCounts = (keepFresh = false) =>
  useQuery({
    queryKey: COUNTS_KEY,
    queryFn: () => api.get<AdminReviewCounts>('/admin/review/counts'),
    refetchInterval: keepFresh ? 120_000 : false,
    retry: false,
  });

/** GET /admin/review/plays */
export const useReviewPlays = (status: ReviewListStatus, page = 1, enabled = true) =>
  useQuery({
    queryKey: playsKey(status, page),
    queryFn: () => api.get<AdminReviewPlaysResponse>(`/admin/review/plays${qs(status, page)}`),
    enabled,
    refetchOnWindowFocus: status === 'done',
  });

/** GET /admin/review/names */
export const useReviewNames = (status: ReviewListStatus, page = 1, enabled = true) =>
  useQuery({
    queryKey: namesKey(status, page),
    queryFn: () => api.get<AdminReviewNamesResponse>(`/admin/review/names${qs(status, page)}`),
    enabled,
    refetchOnWindowFocus: status === 'done',
  });

function useAfterDecision() {
  const qc = useQueryClient();
  return (counts: AdminReviewCounts, area: 'plays' | 'names') => {
    qc.setQueryData(COUNTS_KEY, counts);
    void qc.invalidateQueries({ queryKey: [...ADMIN_REVIEW_KEY, area, 'done'] });
    void qc.invalidateQueries({ queryKey: ['leaderboard'] });
  };
}

/** POST /admin/review/plays/:id */
export function useDecidePlay() {
  const qc = useQueryClient();
  const after = useAfterDecision();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: AdminReviewPlayDecision }) =>
      api.post<AdminReviewPlayResult>(`/admin/review/plays/${id}`, body),
    onSuccess: (r) => {
      qc.setQueriesData<AdminReviewPlaysResponse>({ queryKey: [...ADMIN_REVIEW_KEY, 'plays', 'pending'] }, (old) =>
        old
          ? {
              ...old,
              counts: r.counts,
              items: old.items.map((it) =>
                it.id === r.id ? { ...it, status: r.status, run: { ...it.run, run_score: r.run_score } } : it,
              ),
            }
          : old,
      );
      after(r.counts, 'plays');
    },
  });
}

/** POST /admin/review/names/:kind/:id */
export function useDecideName() {
  const qc = useQueryClient();
  const after = useAfterDecision();
  return useMutation({
    mutationFn: ({ kind, id, body }: { kind: ReviewNameKind; id: number; body: AdminReviewNameDecision }) =>
      api.post<AdminReviewNameResult>(`/admin/review/names/${kind}/${id}`, body),
    onSuccess: (r) => {
      // the row keeps the reported name; the page marks it decided (and shows the new name) from the answer
      qc.setQueriesData<AdminReviewNamesResponse>({ queryKey: [...ADMIN_REVIEW_KEY, 'names', 'pending'] }, (old) =>
        old ? { ...old, counts: r.counts } : old,
      );
      after(r.counts, 'names');
    },
  });
}
