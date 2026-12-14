// Fallback for station 9 · จับคู่กล้วยไม้และเฟิน (design/screens/FBOrchidMatch.dc.html): pure rules (no DOM).
// Memory pairs: the cards lie face down; turn two, a pair of the same picture stays up (matched), two different
// pictures turn back (the renderer turns them back after a moment, or at once when a third card is tapped).
// RawResult (shared/src/rules/steps/fb_orchidmatch.ts, moves_time): rawScore = pairs found;
// extra.pairsFound, extra.flips = cards turned face up (every single card), extra.seconds = time used.
import type { DifficultyParams, RawResult } from '@bcq/shared';
import { num, rng, shuffle } from '../_shared/rng';

/** pictures available for pairs (stand-ins until staff upload orchid / fern pictures, see assets.ts) */
export const MAX_PAIRS = 10;
export const MIN_PAIRS = 2;

export interface MatchConfig {
  seconds: number;
  pairs: number;
}

export function configFor(params: DifficultyParams): MatchConfig {
  const p = (params ?? {}) as Record<string, unknown>;
  return { seconds: num(p.seconds, 75), pairs: Math.max(MIN_PAIRS, Math.min(MAX_PAIRS, Math.floor(num(p.pairs, 8)))) };
}

/** grid columns: 3 for up to 12 cards (the design), 4 above */
export const columnsFor = (cards: number) => (cards <= 12 ? 3 : 4);

export type CardState = 'down' | 'open' | 'done';
export interface Card {
  /** picture 0..pairs-1 */
  face: number;
  state: CardState;
}

export interface MatchState {
  cards: Card[];
  /** indices face up and not matched yet (0..2) */
  open: number[];
  flips: number;
  pairsFound: number;
  /** pairs of different pictures turned */
  misses: number;
}

/** the deal: each picture twice, shuffled with the seed */
export function deal(cfg: MatchConfig, seed: number): MatchState {
  const faces: number[] = [];
  for (let f = 0; f < cfg.pairs; f++) faces.push(f, f);
  return { cards: shuffle(rng(seed), faces).map((face) => ({ face, state: 'down' as const })), open: [], flips: 0, pairsFound: 0, misses: 0 };
}

/** turn back two different open cards */
export function hide(s: MatchState): MatchState {
  if (s.open.length < 2) return s;
  return { ...s, cards: s.cards.map((c, i) => (s.open.includes(i) ? { ...c, state: 'down' } : c)), open: [] };
}

export type FlipOutcome = 'ignored' | 'first' | 'match' | 'mismatch';

export function flip(s0: MatchState, i: number): { state: MatchState; outcome: FlipOutcome } {
  const card = s0.cards[i];
  if (!card || card.state !== 'down') return { state: s0, outcome: 'ignored' };
  // a third card while two different ones are still up: they turn back first
  const s = s0.open.length >= 2 ? hide(s0) : s0;
  const cards = s.cards.map((c, k) => (k === i ? { ...c, state: 'open' as const } : c));
  const open = [...s.open, i];
  const flips = s.flips + 1;
  if (open.length === 1) return { state: { ...s, cards, open, flips }, outcome: 'first' };
  const [a, b] = open;
  if (cards[a].face === cards[b].face) {
    const done = cards.map((c, k) => (k === a || k === b ? { ...c, state: 'done' as const } : c));
    return { state: { ...s, cards: done, open: [], flips, pairsFound: s.pairsFound + 1 }, outcome: 'match' };
  }
  return { state: { ...s, cards, open, flips, misses: s.misses + 1 }, outcome: 'mismatch' };
}

export const isComplete = (s: MatchState, cfg: MatchConfig) => s.pairsFound >= cfg.pairs;

export function resultOf(cfg: MatchConfig, s: MatchState, durationMs: number, timeUp: boolean, events: RawResult['events']): RawResult {
  return {
    rawScore: s.pairsFound,
    durationMs: Math.round(durationMs),
    events,
    extra: {
      pairsFound: s.pairsFound,
      flips: s.flips,
      seconds: Math.round(durationMs / 100) / 10,
      pairs: cfg.pairs,
      misses: s.misses,
      time_up: timeUp ? 1 : 0,
    },
  };
}

// ------------------------------------------------------------------ design preset (visual test)

/**
 * The design: 6 pairs (12 cards, 3 columns), orchid + fern pairs matched, the two bromeliads just turned up,
 * 14 cards turned, 0:51. Faces: 0 orchid, 1 fern, 2 bromeliad (picture order in assets.ts).
 */
export function designState(): MatchState {
  const D: [number, CardState][] = [
    [0, 'done'], [3, 'down'], [4, 'down'],
    [5, 'down'], [1, 'done'], [2, 'open'],
    [3, 'down'], [0, 'done'], [4, 'down'],
    [1, 'done'], [2, 'open'], [5, 'down'],
  ];
  return { cards: D.map(([face, state]) => ({ face, state })), open: [5, 10], flips: 14, pairsFound: 3, misses: 4 };
}
export const DESIGN = { pairs: 6, clock: 51 };
