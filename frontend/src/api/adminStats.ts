import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { AdminRanking, AdminStats, Mode } from '@bcq/shared';
import { api } from './client';

export const useAdminStats = ({ from, to }: { from: string; to: string }) =>
  useQuery({
    queryKey: ['admin', 'stats', from, to],
    queryFn: () => api.get<AdminStats>(`/admin/stats?from=${from}&to=${to}`),
    placeholderData: keepPreviousData,
  });

export const useAdminRanking = ({ mode, season, page }: { mode: Mode; season: string; page: number }) =>
  useQuery({
    queryKey: ['admin', 'ranking', mode, season, page],
    queryFn: () =>
      api.get<AdminRanking>(`/admin/ranking?mode=${mode}${season ? `&season=${season}` : ''}&page=${page}`),
    placeholderData: keepPreviousData,
  });
