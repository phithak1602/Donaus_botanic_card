// Duel contract (04 §9, 03 §6, 02 §6, 07 "ดวล"): REST for the deck and history, Socket.IO namespace /duel for
// rooms, the random queue, bots and the match itself. The server owns every match: it reads cards from the DB,
// runs the timers, auto-picks on timeout, resolves turns with rules/duel.ts and pays GP through gp_ledger.
//
// Connect: io(`${origin}/duel`, { path: '/socket.io', withCredentials: true }) — the bcq_player cookie signs in.
// No cookie → connect_error message 'NO_SESSION'. Every client→server event takes an ack callback; acks are
// `{ ok: true, ... }` or `{ ok: false, error: DuelErrorCode, match_id? }`.
import type { Element, I18nText, Tier } from './types';
import type { BotLevel, DuelTrophyId } from './rules/duel-match';

export * from './rules/duel-match';

export type DuelMode = 'friend' | 'random' | 'bot';
export type DuelSide = 'p1' | 'p2';
/** turn/match result from the receiving player's point of view */
export type DuelOutcome = 'win' | 'lose' | 'draw';

/** Bot opponents (04 §9 / GDD v0.3 §mascots): level → mascot. Names are i18n keys common_chompoonut/_cattleya/_pruk. */
export const DUEL_BOTS: Record<BotLevel, { mascot: 'chompu' | 'cattleya' | 'pruk'; name_key: string; nickname_th: string }> = {
  easy: { mascot: 'chompu', name_key: 'common_chompoonut', nickname_th: 'น้องชมพูนัชร์' },
  medium: { mascot: 'cattleya', name_key: 'common_cattleya', nickname_th: 'น้องแคทลียา' },
  hard: { mascot: 'pruk', name_key: 'common_pruk', nickname_th: 'น้องพฤกษ์' },
};

// ── cards in a duel ───────────────────────────────────────────────────────────────────────

/**
 * One duel card. Seedlings (borrowed, ATK = duel.borrowed_atk) have seedling=true and no name/art: show i18n
 * `common_seedling_loan` + the pot image. Bot cards have card_id null but a real plant (name/art/element).
 */
export interface DuelCardView {
  /** user_cards.id; null = borrowed seedling or a bot card */
  card_id: number | null;
  seedling: boolean;
  template_id: number | null;
  kind: 'hero' | 'explorer' | null;
  /** plant name in every language that has one (pick the UI language, fall back to th) */
  name: I18nText | null;
  sci: string | null;
  /** card number on the template, e.g. "No.07/10" or "E1/03" */
  no: string | null;
  art: string | null;
  tier: Tier | null;
  /** base ATK (before the habitat bonus) */
  atk: number;
  /** null = no habitat (seedling) */
  element: Element | null;
}

/** A card in a deck / hand. Pick by `slot` (0 … turns-1). */
export interface DuelSlotCard extends DuelCardView {
  slot: number;
}

export interface DuelHandCard extends DuelSlotCard {
  /** already played this match (grey in DuelPick); in sudden death every card may be picked again */
  used: boolean;
}

/** Rules the duel pages need (all from settings `duel`, `duel_live`, `gp_sources`). */
export interface DuelRulesView {
  turns: number;
  wins_needed: number;
  pick_seconds: number;
  reveal_seconds: number;
  result_seconds: number;
  habitat_bonus: boolean;
  bonus_pct: number;
  /** element → the element it beats: forest > water > dry > forest */
  beats: Record<Element, Element>;
  match_atk_band_pct: number;
  borrowed_atk: number;
  queue_wait_seconds: number;
  room_ttl_minutes: number;
  disconnect_turn_seconds: number;
  missed_turns_to_lose: number;
  max_sudden_death_turns: number;
  stickers: number[];
  sticker_cooldown_ms: number;
  duel_win_gp: number;
  duel_daily_cap: number;
}

// ── REST ──────────────────────────────────────────────────────────────────────────────────

/** GET /api/me/deck and the answer of PUT /api/me/deck (DeckBuilder, DuelLobby "current deck"). */
export interface DeckResponse {
  /** false = the player never saved a deck: `deck` is the default (strongest cards + seedlings) */
  saved: boolean;
  /** exactly `rules.turns` slots */
  deck: DuelSlotCard[];
  /** the same deck as ids (null = seedling) — send this shape back in PUT */
  card_ids: (number | null)[];
  total_atk: number;
  elements: Record<Element | 'none', number>;
  /** every duelable card the player owns (hero + explorer, any season), strongest first */
  pool: (DuelCardView & { in_deck: boolean })[];
  rules: DuelRulesView;
}

/**
 * PUT /api/me/deck body. Up to `turns` ids (fewer → padded with seedlings); null = seedling.
 * 400 errors: VALIDATION, DECK_SIZE, DECK_DUPLICATE, DECK_CARD_NOT_OWNED, DECK_CARD_NOT_DUELABLE (details.card_id).
 */
export interface PutDeckBody {
  card_ids: (number | null)[];
}

export interface DuelGpToday {
  /** GP earned from duels today (Bangkok day) */
  earned: number;
  cap: number;
  left: number;
}

export interface DuelHistoryItem {
  match_id: number;
  mode: DuelMode;
  bot_level: BotLevel | null;
  /** nickname only (PDPA); bots: DUEL_BOTS[level].nickname_th (use name_key for i18n); null = hidden (reported) */
  opponent: { nickname: string | null; is_bot: boolean; bot_level: BotLevel | null };
  /** abandoned = both players left (no result) */
  result: DuelOutcome | 'abandoned';
  /** "my-their" wins, e.g. "3-1" */
  score: string;
  /** a sudden-death turn was played */
  sudden_death: boolean;
  /** how it ended: score, an opponent's forfeit (left the match), disconnect, or the sudden-death limit */
  end_reason: DuelEndReason | null;
  /** GP this player got from the match (0 for losses, bots and after the daily cap) */
  gp_awarded: number;
  ended_at: string | null;
}

/** GET /api/me/duels?limit=20 (max 50) — DuelHistory. */
export interface DuelHistoryResponse {
  stats: { played: number; wins: number; losses: number; draws: number };
  gp_today: DuelGpToday;
  /** in DUEL_TROPHIES order; earned_at null = not earned yet (i18n duelhistory_t1/t2/t3) */
  trophies: { id: DuelTrophyId; earned: boolean; earned_at: string | null }[];
  recent: DuelHistoryItem[];
  /** the player's live activity, if any (resume DuelPick / DuelRoom / DuelMatching) */
  active: DuelActivity | null;
}

export interface DuelTurnView {
  no: number;
  sudden_death: boolean;
  you: DuelTurnSide;
  opponent: DuelTurnSide;
  /** from the receiving player's side */
  result: DuelOutcome;
}

export interface DuelTurnSide {
  /** null when the side forfeited the turn (was disconnected) */
  card: DuelSlotCard | null;
  /** ATK after the habitat bonus */
  atk_final: number;
  /** got the +bonus_pct habitat bonus this turn */
  bonus: boolean;
  /** the server picked this card because time ran out */
  random: boolean;
  /** missed the turn (disconnected longer than duel.disconnect_turn_seconds) */
  forfeit: boolean;
}

/** GET /api/me/duels/:id — finished (or abandoned) match, e.g. DuelResult/DuelLose after a page reload. 404 DUEL_NOT_FOUND. */
export interface DuelMatchDetail extends DuelHistoryItem {
  status: 'playing' | 'finished' | 'abandoned';
  turns: DuelTurnView[];
  gp_today: DuelGpToday;
}

// ── Socket.IO /duel ───────────────────────────────────────────────────────────────────────

export const DUEL_NAMESPACE = '/duel';

/** client → server (every one takes an ack) */
export const DUEL_C2S = {
  /** what am I doing right now → DuelStatusAck (call on page mount / after reconnect) */
  status: 'duel:status',
  /** DuelRoom "create": → RoomCreatedAck. Leaves the queue / an older room first. */
  roomCreate: 'room:create',
  /** DuelRoom "join": {room_code} → { ok, match_id } (match:start follows) */
  roomJoin: 'room:join',
  /** DuelRoom back / cancel: drop my waiting room */
  roomLeave: 'room:leave',
  /** DuelMatching: join the random queue → QueueAck */
  queue: 'match:queue',
  /** DuelMatching cancel */
  cancel: 'match:cancel',
  /** DuelLobby bot card: {level} → { ok, match_id } (match:start follows) */
  bot: 'match:bot',
  /** DuelPick page mount / reconnect: {match_id} → MatchStateAck (full snapshot) */
  state: 'match:state',
  /** DuelPick: {slot} (preferred) or {card_id} → { ok, no, slot } */
  pick: 'turn:pick',
  /** stickers: {sticker_id} (one of rules.stickers) → { ok } */
  sticker: 'sticker:send',
  /** give up (back button in a match): the opponent wins at once → { ok } */
  leave: 'match:leave',
} as const;

/** server → client (sent to every open tab of the player) */
export const DUEL_S2C = {
  /** on connect and whenever the activity changes: DuelStatusEvent */
  status: 'duel:status',
  /** friend room: the code expired (room_ttl_minutes) — {room_code} */
  roomExpired: 'room:expired',
  /** random queue gave up after queue_wait_seconds: QueueTimeoutEvent (offer a bot) */
  queueTimeout: 'match:queue_timeout',
  /** a match was made (room join / queue / bot): MatchStartEvent → go to /duel/play/:match_id */
  start: 'match:start',
  /** pick phase begins: TurnStartEvent (DuelPick; also re-sent with a new deadline after a reconnect) */
  turnStart: 'turn:start',
  /** the opponent locked a card (no card shown): { match_id, no } */
  opponentPicked: 'turn:opponent_picked',
  /** my own pick, echoed to all my tabs: { match_id, no, slot } */
  picked: 'turn:picked',
  /** both cards locked (or auto-picked): TurnLockedEvent → DuelReveal 3-2-1 */
  locked: 'turn:locked',
  /** cards face up: TurnRevealEvent → DuelArena */
  reveal: 'turn:reveal',
  /** 5 turns tied: SuddenDeathEvent → DuelSuddenDeath, then turn:start with sudden_death=true */
  suddenDeath: 'match:sudden_death',
  /** match over: MatchEndEvent → /duel/play/:id/result (DuelResult / DuelLose) */
  end: 'match:end',
  /** sticker from the opponent: StickerEvent */
  sticker: 'sticker',
  /** OpponentPresenceEvent */
  opponentLeft: 'opponent:disconnected',
  opponentBack: 'opponent:reconnected',
  /** something went wrong outside an ack: { code: DuelErrorCode, match_id? } */
  error: 'duel:error',
} as const;

export type DuelErrorCode =
  | 'NO_SESSION'
  | 'VALIDATION'
  | 'RATE_LIMITED'
  | 'ALREADY_IN_MATCH'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_OWN'
  | 'ROOM_HOST_AWAY'
  | 'ROOM_BUSY'
  | 'NOT_IN_MATCH'
  | 'MATCH_NOT_ACTIVE'
  | 'NOT_PICK_PHASE'
  | 'ALREADY_PICKED'
  | 'CARD_USED'
  | 'BAD_CARD'
  | 'BAD_STICKER'
  | 'STICKER_COOLDOWN'
  | 'SAVE_FAILED'
  | 'SERVER_ERROR';

export type DuelAckError = { ok: false; error: DuelErrorCode; match_id?: number };
export type DuelAck<T extends object = object> = ({ ok: true } & T) | DuelAckError;

export type DuelActivity =
  | { kind: 'queue'; since: string; until: string }
  | { kind: 'room'; room_code: string; qr_text: string; expires_at: string }
  | { kind: 'match'; match_id: number };

export interface DuelStatusEvent {
  active: DuelActivity | null;
  /** server clock when sent — countdowns use (expires_at/until - server_now), not the phone clock */
  server_now: string;
}
export type DuelStatusAck = DuelAck<DuelStatusEvent>;

// payloads (client → server)
export interface RoomJoinPayload {
  room_code: string;
}
export interface BotPayload {
  level: BotLevel;
}
export interface MatchIdPayload {
  match_id: number;
}
export interface PickPayload {
  match_id?: number;
  /** deck slot 0 … turns-1 (needed to tell seedlings apart) */
  slot?: number;
  /** alternative: user_cards.id of an owned card in the hand */
  card_id?: number;
}
export interface StickerPayload {
  sticker_id: number;
}

// acks
/** qr_text = `${PUBLIC_BASE_URL}/duel/room?code=1234` (render as a QR; the Scanner/DuelRoom read `code`) */
export type RoomCreatedAck = DuelAck<{ room_code: string; qr_text: string; expires_at: string; server_now: string }>;
/** queued_at = when this player entered the queue (= since); "waited" = server_now - queued_at, on the server clock */
export type QueueAck = DuelAck<{ since: string; until: string; queued_at: string; deck_atk: number; server_now: string }>;
export type MatchJoinAck = DuelAck<{ match_id: number }>;
export type PickAck = DuelAck<{ no: number; slot: number }>;
export type MatchStateAck = DuelAck<MatchStateSnapshot>;

// events (server → client)
export interface QueueTimeoutEvent {
  waited_seconds: number;
  /** a bot level the page can offer (medium) */
  suggest_bot: BotLevel;
}

export interface DuelOpponentView {
  /** nickname only (PDPA); null = hidden because the name was reported. Bots: DUEL_BOTS[level].nickname_th */
  nickname: string | null;
  is_bot: boolean;
  bot_level: BotLevel | null;
  /** bots only: mascot image id */
  mascot: 'chompu' | 'cattleya' | 'pruk' | null;
  deck_atk: number;
}

export interface MatchStartEvent {
  match_id: number;
  mode: DuelMode;
  bot_level: BotLevel | null;
  /** GP is paid only when true (not against bots) */
  gp_eligible: boolean;
  opponent: DuelOpponentView;
  hand: DuelHandCard[];
  deck_atk: number;
  rules: DuelRulesView;
}

export interface TurnStartEvent {
  match_id: number;
  /** 1 … turns; sudden-death turns continue the count (6, 7, …) */
  no: number;
  sudden_death: boolean;
  /** pick before this ISO time; afterwards the server picks a random card */
  deadline: string;
  /** server clock when sent — use (deadline - server_now) for the countdown, not the phone clock */
  server_now: string;
  /** slots that may be picked this turn */
  pickable: number[];
  score: { you: number; opponent: number };
}

export interface TurnLockedEvent {
  match_id: number;
  no: number;
  /** when turn:reveal will arrive (end of the 3-2-1) */
  reveal_at: string;
  server_now: string;
  you_random: boolean;
  opponent_random: boolean;
}

export interface TurnRevealEvent extends DuelTurnView {
  match_id: number;
  score: { you: number; opponent: number };
  /** every turn so far (DuelArena 5-turn result bar) */
  history: { no: number; result: DuelOutcome }[];
  hand: DuelHandCard[];
  /** true when this was the last turn (match:end follows right away) */
  match_over: boolean;
  /** when the next turn:start / match:sudden_death will come (null when match_over) */
  next_at: string | null;
}

export interface SuddenDeathEvent {
  match_id: number;
  score: { you: number; opponent: number };
  /** 1 for the first tiebreak turn, 2 … if tiebreaks are drawn too */
  round: number;
  /** turn:start follows at this time */
  starts_at: string;
}

export type DuelEndReason = 'score' | 'forfeit' | 'disconnect' | 'sudden_death_limit' | 'abandoned';

export interface MatchEndEvent {
  match_id: number;
  result: DuelOutcome;
  reason: DuelEndReason;
  score: { you: number; opponent: number };
  sudden_death: boolean;
  is_bot: boolean;
  /** GP paid for this win (0 for a loss/draw, bots, or when the daily cap is used up) */
  gp_awarded: number;
  gp_balance: number;
  gp_today: DuelGpToday;
  /** convenience: gp_today.left */
  daily_cap_left: number;
  server_now: string;
}

export interface StickerEvent {
  match_id: number;
  sticker_id: number;
  from: 'opponent' | 'you';
}

export interface OpponentPresenceEvent {
  match_id: number;
  /** disconnected: the opponent misses the turn if not back by this time; reconnected: null */
  grace_until: string | null;
}

/** match:state ack — everything DuelPick/DuelArena need to (re)draw a live match. */
export interface MatchStateSnapshot extends MatchStartEvent {
  phase: 'pick' | 'locked' | 'result' | 'finished';
  turn: {
    no: number;
    sudden_death: boolean;
    deadline: string | null;
    reveal_at: string | null;
    you_picked: number | null;
    opponent_picked: boolean;
    pickable: number[];
  } | null;
  score: { you: number; opponent: number };
  turns: DuelTurnView[];
  opponent_connected: boolean;
  server_now: string;
}


