// Pure duel-match rules on top of rules/duel.ts (04 §9, 03 §6): deck validation, the live-match settings,
// auto-pick, turn forfeits, what happens after a turn (next / sudden death / finished), bot decks and trophies.
// Used by the server (match authority) and by tests; never call the network or the clock here.
import type { DuelSettings, Element, Tier } from '../types';
import { matchStatus, resolveTurn, type DuelCard, type TurnResult } from './duel';

// ── live-match settings (settings row `duel_live`, migration 005; in seed.sql since 1.0.6) ─────────────────────────

export type BotLevel = 'easy' | 'medium' | 'hard';
export const BOT_LEVELS: readonly BotLevel[] = ['easy', 'medium', 'hard'] as const;

/** Timings and limits of a live match. Every number is a ⚙ setting (row `duel_live`). */
export interface DuelLiveSettings {
  /** DuelMatching: seconds in the random queue before the server gives up and suggests a bot */
  queue_wait_seconds: number;
  /** DuelReveal: 3-2-1 countdown between "both locked" and the reveal */
  reveal_seconds: number;
  /** DuelArena: seconds the turn result stays before the next turn starts */
  result_seconds: number;
  /** DuelRoom: a room code lives this long while nobody joins */
  room_ttl_minutes: number;
  /** a player who misses this many turns (disconnected past duel.disconnect_turn_seconds) loses the match */
  missed_turns_to_lose: number;
  /** sudden-death turns played at most; still tied after that = the match ends in a draw (no GP) */
  max_sudden_death_turns: number;
  /** sticker ids the client may send (labels are i18n duelarena_st1..6) */
  stickers: number[];
  /** minimum gap between two stickers from one player */
  sticker_cooldown_ms: number;
  /** bot "thinking" time before it locks a card: [min, max] seconds */
  bot_think_seconds: [number, number];
  /** bot card ATK = the player's card ATK × pct / 100, slot by slot (seedlings stay seedlings) */
  bot_atk_pct: Record<BotLevel, number>;
}

/**
 * Same values as migration 005_duel_live_settings.sql (and seed.sql). Only used when that row is missing or a key is absent
 * (the server logs a warning); edit the numbers in the settings table, not here.
 */
export const DUEL_LIVE_DEFAULTS: DuelLiveSettings = {
  queue_wait_seconds: 30,
  reveal_seconds: 3,
  result_seconds: 4,
  room_ttl_minutes: 10,
  missed_turns_to_lose: 2,
  max_sudden_death_turns: 3,
  stickers: [1, 2, 3, 4, 5, 6],
  sticker_cooldown_ms: 1500,
  bot_think_seconds: [1, 4],
  bot_atk_pct: { easy: 85, medium: 100, hard: 110 },
};

/** Merge a raw settings value over the defaults (unknown / wrongly typed keys are ignored). */
export function duelLiveSettings(raw: unknown): { value: DuelLiveSettings; missing: string[] } {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out = { ...DUEL_LIVE_DEFAULTS, bot_atk_pct: { ...DUEL_LIVE_DEFAULTS.bot_atk_pct } } as DuelLiveSettings;
  const missing: string[] = [];
  const num = (k: keyof DuelLiveSettings) => {
    const v = r[k];
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) (out as any)[k] = v;
    else missing.push(k);
  };
  num('queue_wait_seconds');
  num('reveal_seconds');
  num('result_seconds');
  num('room_ttl_minutes');
  num('missed_turns_to_lose');
  num('max_sudden_death_turns');
  num('sticker_cooldown_ms');
  if (Array.isArray(r.stickers) && r.stickers.every((x) => Number.isInteger(x))) out.stickers = r.stickers as number[];
  else missing.push('stickers');
  const think = r.bot_think_seconds;
  if (Array.isArray(think) && think.length === 2 && think.every((x) => typeof x === 'number' && x >= 0)) {
    out.bot_think_seconds = [Math.min(think[0], think[1]), Math.max(think[0], think[1])];
  } else missing.push('bot_think_seconds');
  const pct = r.bot_atk_pct as Record<string, unknown> | undefined;
  if (pct && BOT_LEVELS.every((l) => typeof pct[l] === 'number')) out.bot_atk_pct = pct as Record<BotLevel, number>;
  else missing.push('bot_atk_pct');
  return { value: out, missing };
}

// ── deck ──────────────────────────────────────────────────────────────────────────────────

export type DeckErrorCode = 'DECK_SIZE' | 'DECK_DUPLICATE' | 'DECK_CARD_NOT_OWNED' | 'DECK_CARD_NOT_DUELABLE';

/**
 * PUT /me/deck: up to `turns` entries, each a user_cards id or null (= borrowed seedling); missing slots are
 * filled with null. Card ids must be distinct, owned and duelable (hero/explorer with ATK, 04 §9.1/§9.8).
 * `owned` = every card id the player owns; `duelable` = the subset that may be used in a duel.
 */
export function checkDeck(
  ids: readonly (number | null)[],
  owned: ReadonlySet<number>,
  duelable: ReadonlySet<number>,
  s: Pick<DuelSettings, 'turns'>,
): { ok: true; ids: (number | null)[] } | { ok: false; code: DeckErrorCode; card_id?: number } {
  if (ids.length > s.turns) return { ok: false, code: 'DECK_SIZE' };
  const seen = new Set<number>();
  for (const id of ids) {
    if (id == null) continue;
    if (seen.has(id)) return { ok: false, code: 'DECK_DUPLICATE', card_id: id };
    seen.add(id);
    if (!owned.has(id)) return { ok: false, code: 'DECK_CARD_NOT_OWNED', card_id: id };
    if (!duelable.has(id)) return { ok: false, code: 'DECK_CARD_NOT_DUELABLE', card_id: id };
  }
  const out = ids.slice();
  while (out.length < s.turns) out.push(null);
  return { ok: true, ids: out };
}

/** Deck used when the player never saved one: the strongest duelable cards, seedlings for the rest. */
export function defaultDeckIds(cards: readonly { id: number; atk: number }[], s: Pick<DuelSettings, 'turns'>): (number | null)[] {
  const ids: (number | null)[] = [...cards]
    .sort((a, b) => b.atk - a.atk || a.id - b.id)
    .slice(0, s.turns)
    .map((c) => c.id);
  while (ids.length < s.turns) ids.push(null);
  return ids;
}

// ── picking ───────────────────────────────────────────────────────────────────────────────

/** Slots a player may pick this turn: unused ones, or every slot in sudden death (04 §9.6 "any card in the deck"). */
export function pickableSlots(used: readonly boolean[], suddenDeath: boolean): number[] {
  return used.map((u, i) => (suddenDeath || !u ? i : -1)).filter((i) => i >= 0);
}

/** Timeout pick (04 §9.3 "หมดเวลาระบบสุ่ม"): a random pickable slot, -1 when none. */
export function autoPickSlot(used: readonly boolean[], suddenDeath: boolean, rnd: () => number): number {
  const free = pickableSlots(used, suddenDeath);
  if (!free.length) return -1;
  return free[Math.min(free.length - 1, Math.floor(rnd() * free.length))];
}

// ── one turn ──────────────────────────────────────────────────────────────────────────────

export interface TurnOutcome {
  p1Atk: number;
  p2Atk: number;
  p1Bonus: boolean;
  p2Bonus: boolean;
  result: TurnResult;
}

/**
 * A turn where a side may have forfeited (disconnected past the grace time, 03 §6): the forfeiting side plays
 * no card (ATK 0) and loses the turn; both forfeiting = draw. Otherwise resolveTurn (ATK + habitat bonus).
 */
export function turnOutcome(
  p1: DuelCard | null,
  p2: DuelCard | null,
  s: Pick<DuelSettings, 'habitat_bonus' | 'bonus_pct'>,
): TurnOutcome {
  if (p1 && p2) {
    const r = resolveTurn(p1, p2, s);
    return { p1Atk: r.p1Atk, p2Atk: r.p2Atk, p1Bonus: r.p1Bonus, p2Bonus: r.p2Bonus, result: r.result };
  }
  return {
    p1Atk: p1 ? p1.atk : 0,
    p2Atk: p2 ? p2.atk : 0,
    p1Bonus: false,
    p2Bonus: false,
    result: p1 ? 'p1' : p2 ? 'p2' : 'draw',
  };
}

export type AfterTurn =
  | { next: 'turn' }
  | { next: 'sudden_death' }
  | { next: 'finished'; winner: 'p1' | 'p2' | null; reason: 'score' | 'disconnect' | 'sudden_death_limit' };

/**
 * What follows a revealed turn. `missed` = turns each side forfeited so far (including this one).
 * Missing `missed_turns_to_lose` turns loses the match (both at once = no winner).
 * Regular turns use matchStatus (first to wins_needed, or more wins after all turns, tie → sudden death).
 * In sudden death the first non-draw turn wins; after max_sudden_death_turns draws the match is drawn.
 */
export function afterTurn(
  st: {
    score: { p1: number; p2: number };
    regularTurnsPlayed: number;
    suddenTurnsPlayed: number;
    lastResult: TurnResult;
    missed: { p1: number; p2: number };
  },
  s: Pick<DuelSettings, 'turns' | 'wins_needed'>,
  live: Pick<DuelLiveSettings, 'missed_turns_to_lose' | 'max_sudden_death_turns'>,
): AfterTurn {
  const lim = Math.max(1, live.missed_turns_to_lose);
  const out1 = st.missed.p1 >= lim;
  const out2 = st.missed.p2 >= lim;
  if (out1 || out2) return { next: 'finished', winner: out1 && out2 ? null : out1 ? 'p2' : 'p1', reason: 'disconnect' };
  if (st.suddenTurnsPlayed > 0) {
    if (st.lastResult !== 'draw') return { next: 'finished', winner: st.lastResult, reason: 'score' };
    if (st.suddenTurnsPlayed >= live.max_sudden_death_turns) return { next: 'finished', winner: null, reason: 'sudden_death_limit' };
    return { next: 'sudden_death' };
  }
  const m = matchStatus({ p1: st.score.p1, p2: st.score.p2, turnsPlayed: st.regularTurnsPlayed }, s);
  if (m.state === 'finished') return { next: 'finished', winner: m.winner, reason: 'score' };
  if (m.state === 'sudden_death') {
    if (live.max_sudden_death_turns <= 0) return { next: 'finished', winner: null, reason: 'sudden_death_limit' };
    return { next: 'sudden_death' };
  }
  return { next: 'turn' };
}

// ── bots ──────────────────────────────────────────────────────────────────────────────────

/** Small seeded PRNG (mulberry32) so a bot match can be replayed from its seed. Returns [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BotSlotPlan {
  seedling: boolean;
  atk: number;
  tier: Tier | null;
  /** index into the plant list the caller offers (distinct while the list lasts) */
  plantIndex: number | null;
}

/**
 * Bot deck that mirrors the player's deck slot by slot: a seedling stays a seedling, a card becomes a bot card
 * of the same tier with ATK × bot_atk_pct[level] / 100 (rounded down) on a random plant from the caller's list.
 */
export function botDeckPlan(
  player: readonly { seedling: boolean; atk: number; tier: Tier | null }[],
  level: BotLevel,
  plantCount: number,
  live: Pick<DuelLiveSettings, 'bot_atk_pct'>,
  s: Pick<DuelSettings, 'borrowed_atk'>,
  rnd: () => number,
): BotSlotPlan[] {
  const order = Array.from({ length: plantCount }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  let next = 0;
  return player.map((c) => {
    if (c.seedling) return { seedling: true, atk: s.borrowed_atk, tier: null, plantIndex: null };
    const plantIndex = plantCount ? order[next++ % plantCount] : null;
    return { seedling: false, atk: Math.floor((c.atk * live.bot_atk_pct[level]) / 100), tier: c.tier, plantIndex };
  });
}

/** Element counts of a deck (DeckBuilder "ป่า 2 · น้ำ 0 · แล้ง 2"). Seedlings count as `none`. */
export function deckElements(cards: readonly { element: Element | null }[]): Record<Element | 'none', number> {
  const out: Record<Element | 'none', number> = { forest: 0, water: 0, dry: 0, none: 0 };
  for (const c of cards) out[c.element ?? 'none'] += 1;
  return out;
}

// ── trophies (DuelHistory) ────────────────────────────────────────────────────────────────

export type DuelTrophyId = 'first_win' | 'beat_hard_bot' | 'win_streak_3';
export const DUEL_TROPHIES: readonly DuelTrophyId[] = ['first_win', 'beat_hard_bot', 'win_streak_3'] as const;
/** consecutive wins needed for win_streak_3 (the trophy's name says 3; not a business number) */
const STREAK = 3;

/**
 * Trophies from finished matches in time order (oldest first). `result` per match from the player's side.
 * first_win = any win · beat_hard_bot = a win against the hard bot · win_streak_3 = 3 wins in a row
 * (a draw or loss breaks the streak). `at` = when the trophy was earned (the match that earned it).
 */
export function duelTrophies(
  matches: readonly { result: 'win' | 'lose' | 'draw'; bot_level: BotLevel | null; ended_at: string }[],
): Record<DuelTrophyId, string | null> {
  const out: Record<DuelTrophyId, string | null> = { first_win: null, beat_hard_bot: null, win_streak_3: null };
  let streak = 0;
  for (const m of matches) {
    if (m.result === 'win') {
      streak += 1;
      out.first_win ??= m.ended_at;
      if (m.bot_level === 'hard') out.beat_hard_bot ??= m.ended_at;
      if (streak >= STREAK) out.win_streak_3 ??= m.ended_at;
    } else streak = 0;
  }
  return out;
}
