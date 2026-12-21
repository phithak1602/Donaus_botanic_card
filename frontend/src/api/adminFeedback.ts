import { useQuery } from '@tanstack/react-query';
import type { AdminFeedbackComments, AdminFeedbackSummary, FeedbackSort } from '@bcq/shared';
import { api } from './client';

interface Days {
  from: string;
  to: string;
}

export interface CommentsAsked {
  range: Days;
  stars: number | null;
  textOnly: boolean;
  sort: FeedbackSort;
  page: number;
}

const KEY = ['admin', 'feedback'] as const;

const days = ({ from, to }: Days) => new URLSearchParams({ from, to });

export const useFeedbackSummary = ({ from, to }: Days) =>
  useQuery({
    queryKey: [...KEY, 'summary', from, to],
    queryFn: () => api.get<AdminFeedbackSummary>(`/admin/feedback?${days({ from, to })}`),
    placeholderData: (prev) => prev,
  });

export function useFeedbackComments({ range, stars, textOnly, sort, page }: CommentsAsked) {
  const query = days(range);
  if (stars) query.set('stars', String(stars));
  if (textOnly) query.set('text', '1');
  query.set('sort', sort);
  query.set('page', String(page));
  return useQuery({
    queryKey: [...KEY, 'comments', query.toString()],
    queryFn: () => api.get<AdminFeedbackComments>(`/admin/feedback/comments?${query}`),
    placeholderData: (prev) => prev,
  });
}
