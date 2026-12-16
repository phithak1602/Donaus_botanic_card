import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AdminPinResetResponse, AdminPlayerLookup } from "@bcq/shared";
import { api } from "./client";

export const ADMIN_PLAYERS_KEY = ["admin", "players"] as const;

export const useAdminPlayerLookup = (phone: string | null) =>
  useQuery({
    queryKey: [...ADMIN_PLAYERS_KEY, phone],
    queryFn: () => api.get<AdminPlayerLookup>(`/admin/players?phone=${encodeURIComponent(phone ?? "")}`),
    enabled: phone !== null,
    retry: false,
    staleTime: 0,
  });

export function useAdminPinReset() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (phone: string) => api.post<AdminPinResetResponse>("/admin/players/pin-reset", { phone }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ADMIN_PLAYERS_KEY });
    },
  });
}
