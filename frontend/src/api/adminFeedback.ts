import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { AdminFeedbackComments, AdminFeedbackSummary, FeedbackDays, FeedbackFilter } from '@bcq/shared';
import { api } from './client';

export const useFeedbackSummary = (days: FeedbackDays) =>
  useQuery({
    queryKey: ['admin', 'feedback', 'summary', days],
    queryFn: () => api.get<AdminFeedbackSummary>(`/admin/feedback?days=${days}`),
  });

export const useFeedbackComments = (days: FeedbackDays, filter: FeedbackFilter) =>
  useInfiniteQuery({
    queryKey: ['admin', 'feedback', 'comments', days, filter],
    queryFn: ({ pageParam }) =>
      api.get<AdminFeedbackComments>(
        `/admin/feedback/comments?days=${days}&filter=${filter}&limit=20${pageParam ? `&before=${pageParam}` : ''}`,
      ),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.next ?? undefined,
    placeholderData: (prev) => prev,
  });
