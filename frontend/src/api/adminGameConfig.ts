import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminConfigDraft,
  AdminConfigDraftBody,
  AdminConfigPublish,
  AdminConfigReuse,
  AdminConfigVersion,
  AdminConfigVersionsPage,
  AdminGameConfigDetail,
  AdminGameConfigListRow,
  ConfigTarget,
} from '@bcq/shared';
import { api } from './client';

export const ADMIN_GAME_CONFIG_KEY = ['admin', 'game-config'] as const;

const base = (target: ConfigTarget) => `/admin/game-config/${target}`;

export const useGameConfigList = () =>
  useQuery({ queryKey: ADMIN_GAME_CONFIG_KEY, queryFn: () => api.get<AdminGameConfigListRow[]>('/admin/game-config') });

export const useGameConfig = (target: ConfigTarget) =>
  useQuery({
    queryKey: [...ADMIN_GAME_CONFIG_KEY, target],
    queryFn: () => api.get<AdminGameConfigDetail>(base(target)),
  });

export const useGameConfigVersions = (target: ConfigTarget, before?: number) =>
  useQuery({
    queryKey: [...ADMIN_GAME_CONFIG_KEY, target, 'versions', before ?? null],
    queryFn: () =>
      api.get<AdminConfigVersionsPage>(`${base(target)}/versions${before === undefined ? '' : `?before=${before}`}`),
  });

function useInvalidate() {
  const qc = useQueryClient();
  return (target: ConfigTarget) => {
    void qc.invalidateQueries({ queryKey: ADMIN_GAME_CONFIG_KEY, exact: true });
    void qc.invalidateQueries({ queryKey: [...ADMIN_GAME_CONFIG_KEY, target] });
  };
}

interface TargetVars {
  target: ConfigTarget;
}

export function useSaveDraft() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({ target, body }: TargetVars & { body: AdminConfigDraftBody }) =>
      api.put<AdminConfigDraft>(`${base(target)}/draft`, body),
    onSuccess: (_data, { target }) => done(target),
  });
}

export function useDiscardDraft() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({ target }: TargetVars) => api.del<{ ok: true }>(`${base(target)}/draft`),
    onSuccess: (_data, { target }) => done(target),
  });
}

export function usePublish() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({ target, body }: TargetVars & { body: AdminConfigPublish }) =>
      api.post<AdminConfigVersion>(`${base(target)}/publish`, body),
    onSuccess: (_data, { target }) => done(target),
  });
}

export function useReuseVersion() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({ target, versionNo, body }: TargetVars & { versionNo: number; body: AdminConfigReuse }) =>
      api.post<AdminConfigVersion>(`${base(target)}/versions/${versionNo}/reuse`, body),
    onSuccess: (_data, { target }) => done(target),
  });
}

export function useCancelVersion() {
  const done = useInvalidate();
  return useMutation({
    mutationFn: ({ target, versionNo }: TargetVars & { versionNo: number }) =>
      api.post<AdminConfigVersion>(`${base(target)}/versions/${versionNo}/cancel`),
    onSuccess: (_data, { target }) => done(target),
  });
}
