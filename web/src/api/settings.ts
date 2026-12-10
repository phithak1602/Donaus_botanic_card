// GET /settings/public (prices, max ATK per mode, GP rates, languages …). Cached for the session.
import { useQuery } from '@tanstack/react-query';
import type { PublicSettings } from '@bcq/shared';
import { api } from './client';

export const usePublicSettings = () =>
  useQuery({ queryKey: ['settings', 'public'], queryFn: () => api.get<PublicSettings>('/settings/public'), staleTime: 10 * 60_000 });
