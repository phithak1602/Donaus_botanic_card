import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminStationContent, AdminStationContentSave, StationImageUploaded } from '@bcq/shared';
import { ADMIN_CARDS_KEY, ADMIN_SEASONS_KEY } from './adminCards';
import { api } from './client';

const keyOf = (id: number) => ['admin', 'station-content', id] as const;
const path = (id: number) => `/admin/stations/${id}/content`;

export const useStationContent = (id: number) =>
  useQuery({ queryKey: keyOf(id), queryFn: () => api.get<AdminStationContent>(path(id)) });

export function useSaveStationContent(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AdminStationContentSave) => api.put<AdminStationContent>(path(id), body),
    onSuccess: (content, body) => {
      qc.setQueryData(keyOf(id), content);
      void qc.invalidateQueries({ queryKey: ['admin', 'stations'] });
      void qc.invalidateQueries({ queryKey: ['stations'] });
      if (!body.facts && !body.mascot) return;
      void qc.invalidateQueries({ queryKey: ADMIN_CARDS_KEY });
      void qc.invalidateQueries({ queryKey: ADMIN_SEASONS_KEY });
    },
  });
}

export const useUploadStationImage = (id: number) =>
  useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('image', file);
      return api.upload<StationImageUploaded>(`${path(id)}/images`, form);
    },
  });
