import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AdminStats } from '@bcq/shared';
import { api } from './client';

export const useAdminStats = ({ from, to }: { from: string; to: string }) =>
  useQuery({
    queryKey: ['admin', 'stats', from, to],
    queryFn: () => api.get<AdminStats>(`/admin/stats?from=${from}&to=${to}`),
    placeholderData: keepPreviousData,
  });
