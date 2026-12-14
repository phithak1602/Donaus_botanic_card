// Phase 3 API hooks: submit a play (online, or queued offline), cards, bonus quiz. Contract: shared/src/api-cards.ts.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CardDetailResponse,
  CollectionResponse,
  PlayRequest,
  PlayResponse,
  QuizAnswerResponse,
  QuizQuestion,
  SeasonListItem,
  ShowcaseResponse,
} from '@bcq/shared';
import { api, isApiError } from './client';
import { currentLang } from '@/i18n';
import { enqueuePlay, newClientId } from '@/offline/queue';

export type SubmitOutcome =
  | { kind: 'sent'; result: PlayResponse }
  /** no network: saved in IndexedDB, OfflineSync sends it when back online (Result shows "waiting to send") */
  | { kind: 'queued'; clientPlayId: string };

/**
 * Sends a finished game. Offline (or the server unreachable) → the same body goes to the offline queue with the
 * same client_play_id, so a retry can never count twice. Business errors (CHECKIN_EXPIRED …) are thrown.
 */
export async function submitPlay(body: Omit<PlayRequest, 'client_play_id'> & { client_play_id?: string }): Promise<SubmitOutcome> {
  const client_play_id = body.client_play_id ?? newClientId();
  const full: PlayRequest = { ...body, client_play_id };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    await enqueuePlay('/plays', full as unknown as Record<string, unknown>, client_play_id);
    return { kind: 'queued', clientPlayId: client_play_id };
  }
  try {
    return { kind: 'sent', result: await api.post<PlayResponse>('/plays', full) };
  } catch (e) {
    if (isApiError(e, 'OFFLINE') || (isApiError(e) && e.status >= 500)) {
      await enqueuePlay('/plays', full as unknown as Record<string, unknown>, client_play_id);
      return { kind: 'queued', clientPlayId: client_play_id };
    }
    throw e;
  }
}

/** live / ended seasons for the Collection picker (names in the current language) */
export const useSeasons = () => {
  const lang = currentLang();
  return useQuery({
    queryKey: ['seasons', lang],
    queryFn: () => api.get<SeasonListItem[]>(`/seasons?lang=${lang}`),
    staleTime: 10 * 60_000,
  });
};

/** two random season cards for the first page (public); a failure only leaves the spots empty */
export const useShowcase = () => {
  const lang = currentLang();
  return useQuery({
    queryKey: ['cards', 'showcase', lang],
    queryFn: () => api.get<ShowcaseResponse>(`/cards/showcase?n=2&lang=${lang}`),
    staleTime: Infinity,
    retry: false,
  });
};

export const useCollection = (season?: number) =>
  useQuery({
    queryKey: ['cards', 'collection', season ?? 'current'],
    queryFn: () => api.get<CollectionResponse>(`/me/cards${season ? `?season=${season}` : ''}`),
  });

export const useCard = (id: number | string | null | undefined) =>
  useQuery({ queryKey: ['cards', 'detail', id], queryFn: () => api.get<CardDetailResponse>(`/cards/${id}`), enabled: id != null });

export const useQuiz = (cardId: number | string | null | undefined) =>
  useQuery({ queryKey: ['cards', 'quiz', cardId], queryFn: () => api.get<QuizQuestion>(`/cards/${cardId}/quiz`), enabled: cardId != null });

export function useAnswerQuiz(cardId: number | string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (choice: number) => api.post<QuizAnswerResponse>(`/cards/${cardId}/quiz`, { choice }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cards'] });
      qc.invalidateQueries({ queryKey: ['run'] });
    },
  });
}
