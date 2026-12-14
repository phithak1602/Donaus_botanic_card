// Duel REST hooks (DuelLobby, DuelHistory, DeckBuilder). Contract: shared/src/api-duel.ts.
// The live match (rooms, queue, bots, turns) runs over Socket.IO /duel and is not in this file.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { DeckResponse, DuelHistoryResponse, DuelMatchDetail, PutDeckBody } from '@bcq/shared';
import { api } from './client';

export const DECK_KEY = ['duel', 'deck'] as const;
export const DUELS_KEY = ['duel', 'history'] as const;

/** GET /me/deck: the current deck (default = strongest cards + seedlings when never saved) and the card pool. */
export const useDeck = () => useQuery({ queryKey: DECK_KEY, queryFn: () => api.get<DeckResponse>('/me/deck') });

/** PUT /me/deck: 400 VALIDATION / DECK_SIZE / DECK_DUPLICATE / DECK_CARD_NOT_OWNED / DECK_CARD_NOT_DUELABLE. */
export function useSaveDeck() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: PutDeckBody) => api.put<DeckResponse>('/me/deck', body),
    onSuccess: (d) => qc.setQueryData(DECK_KEY, d),
  });
}

/** GET /me/duels?limit=: stats, GP from duels today, trophies, recent matches and the live activity. */
export const useDuels = (limit = 20) =>
  useQuery({ queryKey: [...DUELS_KEY, limit], queryFn: () => api.get<DuelHistoryResponse>(`/me/duels?limit=${limit}`) });

/** GET /me/duels/:id: one match with its turns (404 DUEL_NOT_FOUND). */
export const useDuelDetail = (id: number | null | undefined, pollWhilePlayingMs: number | false = false) =>
  useQuery({
    queryKey: ['duel', 'match', id],
    queryFn: () => api.get<DuelMatchDetail>(`/me/duels/${id}`),
    enabled: id != null,
    refetchInterval: (q) => (pollWhilePlayingMs && q.state.data?.status === 'playing' ? pollWhilePlayingMs : false),
  });
