// Leaderboard hooks. Contract: shared/src/api-leaderboard.ts (GET /leaderboard public, cached ~30 s on the server;
// POST /reports/nickname needs a player session).
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BoardKind,
  BoardPeriod,
  DuelBoardPeriod,
  DuelBoardResponse,
  DuelRankResponse,
  LeaderboardResponse,
  Mode,
  ReportNicknameRequest,
  ReportNicknameResponse,
} from '@bcq/shared';
import { api } from './client';

export const useLeaderboard = (kind: BoardKind, period: BoardPeriod, mode: Mode | null) =>
  useQuery({
    queryKey: ['leaderboard', kind, period, mode],
    queryFn: () => api.get<LeaderboardResponse>(`/leaderboard?kind=${kind}&period=${period}&mode=${mode}`),
    enabled: mode != null,
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    // keep the previous board on screen while another tab loads
    placeholderData: keepPreviousData,
  });

export const useDuelBoard = (period: DuelBoardPeriod) =>
  useQuery({
    queryKey: ['leaderboard', 'duel', period],
    queryFn: () => api.get<DuelBoardResponse>(`/leaderboard/duel?period=${period}`),
    staleTime: 60_000,
    placeholderData: keepPreviousData,
  });

export const useDuelRank = () =>
  useQuery({ queryKey: ['duel', 'rank'], queryFn: () => api.get<DuelRankResponse>('/me/duel-rank') });

export const useDuelRankUp = (matchId: number | null) =>
  useQuery({
    queryKey: ['duel-rank-up', matchId],
    queryFn: () => api.get<DuelRankResponse>(`/me/duel-rank?match=${matchId}`),
    enabled: matchId != null,
    staleTime: Infinity,
  });

/** Report an improper nickname / group name: it leaves every board at once, so every cached board is stale. */
export function useReportName() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ReportNicknameRequest) => api.post<ReportNicknameResponse>('/reports/nickname', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['leaderboard'] }),
  });
}
