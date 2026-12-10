import type { DuelSettings, Element } from '../types';

export interface DuelCard {
  /** user_cards.id, or null for the borrowed seedling */
  id: number | null;
  atk: number;
  element: Element | null;
  name?: string;
}

/** forest beats water, water beats dry, dry beats forest (docs/04 §9). */
const BEATS: Record<Element, Element> = { forest: 'water', water: 'dry', dry: 'forest' };

export function hasHabitatAdvantage(a: Element | null, b: Element | null): boolean {
  if (!a || !b) return false;
  return BEATS[a] === b;
}

export function finalAtk(card: DuelCard, other: DuelCard, s: Pick<DuelSettings, 'habitat_bonus' | 'bonus_pct'>): number {
  if (s.habitat_bonus && hasHabitatAdvantage(card.element, other.element)) {
    return Math.floor((card.atk * (100 + s.bonus_pct)) / 100);
  }
  return card.atk;
}

export type TurnResult = 'p1' | 'p2' | 'draw';

export function resolveTurn(p1: DuelCard, p2: DuelCard, s: Pick<DuelSettings, 'habitat_bonus' | 'bonus_pct'>) {
  const a = finalAtk(p1, p2, s);
  const b = finalAtk(p2, p1, s);
  const result: TurnResult = a > b ? 'p1' : b > a ? 'p2' : 'draw';
  return { p1Atk: a, p2Atk: b, result, p1Bonus: a !== p1.atk, p2Bonus: b !== p2.atk };
}

export interface MatchScore {
  p1: number;
  p2: number;
  turnsPlayed: number;
}

export type MatchStatus =
  | { state: 'playing' }
  | { state: 'sudden_death' }
  | { state: 'finished'; winner: 'p1' | 'p2' };

/**
 * After each turn: first to wins_needed wins. After all turns, more wins wins;
 * an equal score goes to a sudden-death turn (any card in the deck).
 */
export function matchStatus(score: MatchScore, s: Pick<DuelSettings, 'turns' | 'wins_needed'>): MatchStatus {
  if (score.p1 >= s.wins_needed) return { state: 'finished', winner: 'p1' };
  if (score.p2 >= s.wins_needed) return { state: 'finished', winner: 'p2' };
  if (score.turnsPlayed < s.turns) return { state: 'playing' };
  if (score.p1 > score.p2) return { state: 'finished', winner: 'p1' };
  if (score.p2 > score.p1) return { state: 'finished', winner: 'p2' };
  return { state: 'sudden_death' };
}

/** A deck has `turns` cards; missing slots are filled with borrowed seedlings (ATK from settings). */
export function fillDeck(cards: DuelCard[], s: Pick<DuelSettings, 'turns' | 'borrowed_atk'>): DuelCard[] {
  const deck = cards.slice(0, s.turns);
  while (deck.length < s.turns) deck.push({ id: null, atk: s.borrowed_atk, element: null });
  return deck;
}

export const deckAtk = (deck: DuelCard[]) => deck.reduce((n, c) => n + c.atk, 0);

/** Random matching pairs decks whose total ATK is within ±band % of each other. */
export function withinBand(a: number, b: number, bandPct: number): boolean {
  const hi = Math.max(a, b);
  if (hi === 0) return true;
  return Math.abs(a - b) * 100 <= hi * bandPct;
}

/** Server-side pick when the 10 s run out: a random card not used yet. */
export function randomUnusedIndex(deck: DuelCard[], used: boolean[], rnd: () => number = Math.random): number {
  const free = deck.map((_, i) => i).filter((i) => !used[i]);
  if (!free.length) return -1;
  return free[Math.floor(rnd() * free.length)];
}

/**
 * Bots (no GP): easy = random, medium = strongest card left, hard = sees the player's remaining cards
 * and plays the weakest card that still wins the expected matchup, else its weakest card.
 */
export function botPick(
  level: 'easy' | 'medium' | 'hard',
  deck: DuelCard[],
  used: boolean[],
  opponentLeft: DuelCard[],
  s: Pick<DuelSettings, 'habitat_bonus' | 'bonus_pct'>,
  rnd: () => number = Math.random,
): number {
  const free = deck.map((c, i) => ({ c, i })).filter((x) => !used[x.i]);
  if (!free.length) return -1;
  if (level === 'easy') return free[Math.floor(rnd() * free.length)].i;
  if (level === 'medium') return free.sort((a, b) => b.c.atk - a.c.atk)[0].i;
  const threat = opponentLeft.length
    ? opponentLeft.reduce((best, c) => (c.atk > best.atk ? c : best), opponentLeft[0])
    : { id: null, atk: 0, element: null };
  const winners = free
    .filter((x) => resolveTurn(x.c, threat, s).result === 'p1')
    .sort((a, b) => a.c.atk - b.c.atk);
  if (winners.length) return winners[0].i;
  return free.sort((a, b) => a.c.atk - b.c.atk)[0].i;
}
