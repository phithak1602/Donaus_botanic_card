// AdminCards / AdminCardEdit hooks (contract: shared/src/api-admin-cards.ts). A saved card is written into the
// lists on screen; only the season list is fetched again; the player map/brief caches are left alone (they read the live season).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminCardPatch,
  AdminCardSummary,
  AdminCardTemplate,
  AdminImageUploaded,
  AdminPlant,
  AdminPlantCreate,
  AdminSeason,
  AdminSeasonCreate,
  AdminSeasonPatch,
  AdminSeasonStation,
  AdminSeasonStationPut,
  AdminTranslationMark,
  CardKind,
} from '@bcq/shared';
import { api } from './client';

export const ADMIN_SEASONS_KEY = ['admin', 'seasons'] as const;
export const ADMIN_CARDS_KEY = ['admin', 'card-templates'] as const;
export const ADMIN_PLANTS_KEY = ['admin', 'plants'] as const;

export const useAdminSeasons = () =>
  useQuery({ queryKey: ADMIN_SEASONS_KEY, queryFn: () => api.get<AdminSeason[]>('/admin/seasons') });

export const useSeasonStations = (seasonId: number | null | undefined) =>
  useQuery({
    queryKey: [...ADMIN_SEASONS_KEY, seasonId, 'stations'],
    queryFn: () => api.get<AdminSeasonStation[]>(`/admin/seasons/${seasonId}/stations`),
    enabled: seasonId != null,
  });

export const useAdminPlants = (enabled = true) =>
  useQuery({ queryKey: ADMIN_PLANTS_KEY, queryFn: () => api.get<AdminPlant[]>('/admin/plants'), enabled });

export interface CardFilter {
  season?: number;
  kind?: CardKind;
  translation?: 'pending' | 'done' | 'checked';
  station?: number;
}

export const useCardTemplates = (f: CardFilter, enabled = true) => {
  const qs = new URLSearchParams(
    Object.entries(f)
      .filter(([, v]) => v != null && v !== '')
      .map(([k, v]) => [k, String(v)]),
  ).toString();
  return useQuery({
    queryKey: [...ADMIN_CARDS_KEY, 'list', qs],
    queryFn: () => api.get<AdminCardSummary[]>(`/admin/card-templates${qs ? `?${qs}` : ''}`),
    enabled,
  });
};

export const useCardTemplate = (id: number | null | undefined) =>
  useQuery({
    queryKey: [...ADMIN_CARDS_KEY, id],
    queryFn: () => api.get<AdminCardTemplate>(`/admin/card-templates/${id}`),
    enabled: id != null && Number.isFinite(id),
  });

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ADMIN_SEASONS_KEY });
    void qc.invalidateQueries({ queryKey: [...ADMIN_CARDS_KEY, 'list'] });
    void qc.invalidateQueries({ queryKey: ADMIN_PLANTS_KEY });
  };
}

function useCardSaved() {
  const qc = useQueryClient();
  return (card: AdminCardTemplate) => {
    void qc.invalidateQueries({ queryKey: ADMIN_CARDS_KEY, refetchType: 'none' });
    void qc.invalidateQueries({ queryKey: ADMIN_PLANTS_KEY, refetchType: 'none' });
    qc.setQueryData([...ADMIN_CARDS_KEY, card.id], card);
    qc.setQueriesData<AdminCardSummary[]>({ queryKey: [...ADMIN_CARDS_KEY, 'list'] }, (rows) =>
      rows?.map((row) => (row.id === card.id ? card : row)),
    );
    qc.setQueryData<AdminSeasonStation[]>([...ADMIN_SEASONS_KEY, card.season_id, 'stations'], (rows) =>
      rows?.map((row) =>
        row.template?.id === card.id
          ? {
              ...row,
              template: card,
              plant: { id: card.plant_id, name_th: card.plant_name_th, scientific: card.scientific },
            }
          : row,
      ),
    );
    void qc.invalidateQueries({ queryKey: ADMIN_SEASONS_KEY, exact: true });
  };
}

export function useCreateSeason() {
  const done = useRefresh();
  return useMutation({
    mutationFn: (b: AdminSeasonCreate) => api.post<AdminSeason>('/admin/seasons', b),
    onSuccess: done,
  });
}

export function usePatchSeason() {
  const done = useRefresh();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: AdminSeasonPatch }) =>
      api.patch<AdminSeason>(`/admin/seasons/${id}`, patch),
    onSuccess: done,
  });
}

export function usePutSeasonStation() {
  const done = useRefresh();
  return useMutation({
    mutationFn: ({ seasonId, stationId, body }: { seasonId: number; stationId: number; body: AdminSeasonStationPut }) =>
      api.put<AdminSeasonStation>(`/admin/seasons/${seasonId}/stations/${stationId}`, body),
    onSuccess: done,
  });
}

export function useCreatePlant() {
  const done = useRefresh();
  return useMutation({
    mutationFn: (b: AdminPlantCreate) => api.post<AdminPlant>('/admin/plants', b),
    onSuccess: done,
  });
}

export function usePatchCard() {
  const done = useCardSaved();
  return useMutation({
    mutationFn: ({ id, patch }: { id: number; patch: AdminCardPatch }) =>
      api.patch<AdminCardTemplate>(`/admin/card-templates/${id}`, patch),
    onSuccess: done,
  });
}

export function useMarkTranslation() {
  const done = useCardSaved();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: AdminTranslationMark }) =>
      api.post<AdminCardTemplate>(`/admin/card-templates/${id}/translation`, body),
    onSuccess: done,
  });
}

/** POST …/images?slot= (multipart "image"); slot "item" only stores the file and returns its URL. */
export function useCardImage() {
  const done = useCardSaved();
  return useMutation({
    mutationFn: ({ id, slot, file }: { id: number; slot: string; file: File }) => {
      const form = new FormData();
      form.append('image', file);
      return api.upload<AdminImageUploaded>(
        `/admin/card-templates/${id}/images?slot=${encodeURIComponent(slot)}`,
        form,
      );
    },
    onSuccess: (r, v) => {
      if (v.slot !== 'item') done(r.template);
    },
  });
}

export function useRemoveCardImage() {
  const done = useCardSaved();
  return useMutation({
    mutationFn: ({ id, slot }: { id: number; slot: string }) =>
      api.del<AdminCardTemplate>(`/admin/card-templates/${id}/images/${encodeURIComponent(slot)}`),
    onSuccess: done,
  });
}
