// Fallback for stations 4 / 5 · พาพืชกลับบ้าน: pure rules (no DOM). Plant cards come one at a time; the player drags
// each one onto its habitat (ป่าดิบชื้น ทะเลทราย หนองน้ำ ภูเขาสูง). A wrong drop uses the card up (like folkswipe).
// The game ends when every card is placed or the time runs out.
// rawScore = cards put in the right habitat (shared/src/rules/steps/fb_planthome.ts: step = round(raw ÷ plants × 10)).
import type { DifficultyParams, PlantContent, RawResult } from '@bcq/shared';
import { num, rng, shuffle } from '../_shared/rng';

/** design order of the habitat tiles (FBPlantHome.dc.html `_vals().homes`) */
export const HABITATS = ['rainforest', 'desert', 'wetland', 'highland'] as const;
export type Habitat = (typeof HABITATS)[number];

/** i18n key of each tile label (design L10N) */
export const HABITAT_KEY: Record<Habitat, string> = {
  rainforest: 'common_rainforest',
  desert: 'fbplanthome_desert',
  wetland: 'fbplanthome_wetland',
  highland: 'fbplanthome_highlands',
};
/** tile colours (design `h(label, icon, fill, bg)`) */
export const HABITAT_BG: Record<Habitat, string> = { rainforest: '#BFE3B4', desert: '#F7E6B8', wetland: '#CFE6F0', highland: '#E4EFE3' };

export interface PlantCard {
  id: string;
  /** i18n key (default deck) … */
  labelKey?: string;
  /** … or a ready label (staff content, already in the player's language) */
  label?: string;
  /** key of IMG in frontend/src/assets/manifest.ts (default deck) or an image URL (staff content) */
  img: string;
  habitat: Habitat;
}

/**
 * Default deck = only what the design shows (ถังทอง → ทะเลทราย). The real plant list is staff content:
 * PlantContent.gameItems (card_templates.game_assets.items, category = habitat key) — see deckFromPlant.
 */
export const DEFAULT_DECK: PlantCard[] = [{ id: 'golden_barrel', labelKey: 'common_golden_barrel_cactus', img: 'card_golden_barrel', habitat: 'desert' }];

/**
 * Staff content (PlantContent.gameItems) → deck; items whose category is not a habitat key are skipped.
 * No image → the plant's art, else the default picture. Nothing usable → DEFAULT_DECK.
 */
export function deckFromPlant(plant: Pick<PlantContent, 'gameItems' | 'art'> | null | undefined): PlantCard[] {
  const out: PlantCard[] = [];
  for (const it of plant?.gameItems ?? []) {
    if (!(HABITATS as readonly string[]).includes(it.category)) continue;
    out.push({ id: it.id, label: it.label, img: it.image ?? plant?.art ?? DEFAULT_DECK[0].img, habitat: it.category as Habitat });
  }
  return out.length ? out : DEFAULT_DECK;
}

export interface Setup {
  seconds: number;
  /** tiles on screen, design order */
  habitats: Habitat[];
  /** the cards in the order they come (length = settings `plants`) */
  deal: PlantCard[];
}

/**
 * Tiles for the mode: settings `habitats` (3 easy / 4 medium, hard), the deck's own habitats first, then filled in
 * design order; shown in design order. Cards of habitats not on screen are left out. The deck is dealt in seeded
 * order and repeated (reshuffled each pass) until there are `plants` cards.
 */
export function setup(params: DifficultyParams, deck: PlantCard[], seed: number): Setup {
  const p = (params ?? {}) as Record<string, unknown>;
  const n = Math.max(2, Math.min(HABITATS.length, Math.round(num(p.habitats, 4))));
  const used = HABITATS.filter((h) => deck.some((c) => c.habitat === h));
  const pick = new Set<Habitat>(used.slice(0, n));
  for (const h of HABITATS) if (pick.size < n) pick.add(h);
  const habitats = HABITATS.filter((h) => pick.has(h));
  let cards = deck.filter((c) => pick.has(c.habitat));
  if (!cards.length) cards = DEFAULT_DECK;
  const plants = Math.max(1, Math.floor(num(p.plants, 10)));
  const r = rng(seed);
  const deal: PlantCard[] = [];
  while (deal.length < plants) {
    let pass = shuffle(r, cards);
    // no card twice in a row across passes when there is a choice
    if (pass.length > 1 && deal.length && pass[0].id === deal[deal.length - 1].id) pass = [...pass.slice(1), pass[0]];
    deal.push(...pass.slice(0, plants - deal.length));
  }
  return { seconds: Math.max(1, num(p.seconds, 60)), habitats, deal };
}

export interface HomeState {
  /** index of the card on screen (= cards placed so far) */
  i: number;
  correct: number;
  wrong: number;
  streak: number;
  bestStreak: number;
}

export const emptyState = (): HomeState => ({ i: 0, correct: 0, wrong: 0, streak: 0, bestStreak: 0 });
export const isComplete = (st: HomeState, s: Setup) => st.i >= s.deal.length;
export const current = (st: HomeState, s: Setup): PlantCard | null => s.deal[st.i] ?? null;

export type DropOutcome = 'right' | 'wrong' | 'ignored';

/** Drop the current card on a habitat tile. Tiles not on screen / after the end are ignored. */
export function drop(st: HomeState, s: Setup, h: Habitat): { st: HomeState; outcome: DropOutcome } {
  const card = current(st, s);
  if (!card || !s.habitats.includes(h)) return { st, outcome: 'ignored' };
  if (card.habitat === h) {
    const streak = st.streak + 1;
    return { st: { ...st, i: st.i + 1, correct: st.correct + 1, streak, bestStreak: Math.max(st.bestStreak, streak) }, outcome: 'right' };
  }
  return { st: { ...st, i: st.i + 1, wrong: st.wrong + 1, streak: 0 }, outcome: 'wrong' };
}

/** HUD extra "x2": shown from 2 right drops in a row */
export const comboOf = (st: HomeState) => (st.streak >= 2 ? st.streak : 0);

export function resultOf(st: HomeState, s: Setup, durationMs: number, timeUp: boolean, events: RawResult['events']): RawResult {
  return {
    rawScore: st.correct,
    durationMs: Math.round(durationMs),
    events,
    extra: { plants: s.deal.length, correct: st.correct, wrong: st.wrong, best_streak: st.bestStreak, time_up: timeUp ? 1 : 0 },
  };
}

// ------------------------------------------------------------------ design preset (visual test)

/** The design: 5 of 10 right, 2 in a row, 0:27 left, ถังทอง on its way to ทะเลทราย (that tile lit). */
export function designState(): { setup: Setup; st: HomeState; hot: Habitat; left: number } {
  return {
    setup: { seconds: 60, habitats: [...HABITATS], deal: Array.from({ length: 10 }, () => DEFAULT_DECK[0]) },
    st: { i: 5, correct: 5, wrong: 0, streak: 2, bestStreak: 2 },
    hot: 'desert',
    left: 27,
  };
}
