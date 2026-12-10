// Phase 4 run-end hooks: GET /me/runs/:id/summary (RunComplete, ARPhoto). Contract: shared/src/api-explore.ts.
import { useQuery } from '@tanstack/react-query';
import { useLocation, useSearchParams } from 'react-router';
import type { RunSummary } from '@bcq/shared';
import { api, isApiError } from './client';
import { useCurrentRun } from './onboarding';

/** Router state other pages may pass to RunComplete / ARPhoto. */
export interface RunPageState {
  runId?: number;
}

export const useRunSummary = (id: number | null | undefined) =>
  useQuery({
    queryKey: ['run', 'summary', id],
    queryFn: () => api.get<RunSummary>(`/me/runs/${id}/summary`),
    enabled: !!id,
    staleTime: 30_000,
    retry: (n, e) => n < 2 && !isApiError(e),
  });

/**
 * The run a run-end page shows: router state { runId } (e.g. from Result), else ?run=<id> (RunHistory links),
 * else the current run (GET /me/run/current, which still answers a completed run until park close).
 * `missing` = no run to show (no session / no run today).
 */
export function useRunPageId(): { id: number | null; loading: boolean; missing: boolean; fromQuery: number | null } {
  const loc = useLocation();
  const [qs] = useSearchParams();
  const fromState = Number((loc.state as RunPageState | null)?.runId) || null;
  const fromQuery = Number(qs.get('run')) || null;
  const explicit = fromState ?? fromQuery;
  const current = useCurrentRun(!explicit);
  if (explicit) return { id: explicit, loading: false, missing: false, fromQuery };
  const id = current.data?.run?.id ?? null;
  return { id, loading: current.isPending, missing: current.isSuccess && !id, fromQuery };
}
