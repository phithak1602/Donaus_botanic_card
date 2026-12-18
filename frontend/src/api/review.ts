import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { RunReviewRequest, RunReviewResult, RunReviewState } from '@bcq/shared';
import { api, isApiError } from './client';

export const useRunReview = (id: number | null | undefined) =>
  useQuery({
    queryKey: ['run', 'review', id],
    queryFn: () => api.get<RunReviewState>(`/me/runs/${id}/review`),
    enabled: !!id,
    staleTime: 30_000,
    retry: (n, e) => n < 2 && !isApiError(e),
  });

export const useSendReview = (id: number | null | undefined) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RunReviewRequest) => api.post<RunReviewResult>(`/me/runs/${id}/review`, body),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ['run', 'review', id] });
      void qc.invalidateQueries({ queryKey: ['me'] });
      void qc.invalidateQueries({ queryKey: ['rewards'] });
      void qc.invalidateQueries({ queryKey: ['gp-ledger'] });
      void qc.invalidateQueries({ queryKey: ['run', 'current'] });
    },
  });
};
