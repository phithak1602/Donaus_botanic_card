// REST contract, phase 3 (submit a play, cards, bonus quiz). docs/07-api.md, 03 §4, 04 §2–§5.
import type { ShareLinks } from './api-explore';
import type { CardView, CompactEventLog, GameId, I18nText, RawResult, Tier } from './types';

/** POST /plays — sent right after a game (or later from the offline queue, same body). */
export interface PlayRequest {
  checkin_token: string;
  game_type: GameId;
  is_fallback: boolean;
  /** what the game reported through onEnd */
  raw: RawResult;
  duration_ms: number;
  events_digest: CompactEventLog | null;
  /** ISO time the game started on the device (the check-in token is judged at this time, offline plays) */
  client_started_at: string;
  /** idempotency key from the offline queue: the same id twice returns the first result */
  client_play_id: string;
}

export interface PlayResponse {
  play_id: number;
  station_id: number;
  step: number;
  /** null for the heritage station (no ATK) */
  atk: number | null;
  tier: Tier;
  /** the card after this play (upgraded only if better, never downgraded) */
  card: CardView;
  /** true when this play created or upgraded the card */
  upgraded: boolean;
  /** best step before this play in the run, null = first time */
  previous_step: number | null;
  /** GP for the part above the previous best (04 §5) */
  gp_awarded: number;
  gp_balance: number;
  plays_left: number;
  /** all 10 stations passed in this run (→ RunComplete) */
  run_completed: boolean;
  /** run bonuses awarded by this play (complete 10, all step 10 …) */
  bonuses: { kind: string; gp: number }[];
  /** the card's bonus quiz is still open for this player */
  quiz_available: boolean;
  /** suspicious result: card + GP kept, hidden from the leaderboard until reviewed (03 §4) */
  flagged: boolean;
  /** (added) this play passed the 10th station of the run: show RunComplete once (run_completed stays true after) */
  run_just_completed?: boolean;
  /** (added) user_cards.id of the card, for /cards/:id and /cards/:id/quiz */
  card_id?: number;
  /** (added) comma-separated plausibility flags (too_fast, too_long, tap_rate, over_max) when flagged, else null */
  flag_reason?: string | null;
}
/** Errors: CHECKIN_EXPIRED · CHECKIN_INVALID · REPLAY_LIMIT · RUN_EXPIRED · GAME_MISMATCH · VALIDATION */

/** GET /seasons (public): seasons players can see (live / ended; never draft), newest first — Collection's picker */
export interface SeasonListItem {
  id: number;
  /** in the request language (?lang= / lang cookie / Accept-Language), else Thai */
  name: string;
  status: 'live' | 'ended';
  starts_at: string;
  ends_at: string;
}

/** GET /me/cards?season= */
export interface CollectionResponse {
  season: { id: number; name: I18nText };
  /** every card of the season, owned or not (not owned = shadow, owned = false) */
  cards: (CardView & { owned: boolean; station_id: number | null; template_id: number })[];
  owned: number;
  total: number;
}

/** GET /cards/showcase (public): a few station cards of the current season drawn with the card template on the
 *  first page, next to the mascot. Random each call; tier / ATK are a display example (step 6–10, medium row). */
export interface ShowcaseResponse {
  cards: CardView[];
}

/** GET /cards/:id (id = user_cards.id for owned cards) */
export interface CardDetailResponse {
  card: CardView;
  station_id: number | null;
  template_id: number;
  quiz: { available: boolean; answered: boolean; correct: boolean | null };
  /** public share page (og:image) + PNG of this card: /api/share/card/:id(.png) */
  share: ShareLinks;
}

/** GET /cards/:id/quiz — the question without the answer */
export interface QuizQuestion {
  template_id: number;
  q: string;
  choices: string[];
  gp: number;
}
/** POST /cards/:id/quiz {choice} → once per card (409 QUIZ_ALREADY_ANSWERED) */
export interface QuizAnswerResponse {
  correct: boolean;
  answer: number;
  gp_awarded: number;
  gp_balance: number;
}

