// Station 4 · folkswipe (ภูมิปัญญาพื้นบ้าน): pure rules (no DOM).
// Plant parts appear one at a time; the player swipes each one into its folk-use category.
// Result (docs/05, step_rules.folkswipe = ratio of 15): rawScore = correct swipes, step = round(correct ÷ 15 × 10).
// A wrong swipe uses up that item (it is counted in `wrong`, the next item comes); the game ends when
// `items_for_max` items are sorted correctly or the time runs out.
import { num, rng, shuffle } from '../_shared/rng';
import type { DifficultyParams, PlantContent } from '@bcq/shared';

/** Bin order = the design (G4FolkSwipe.dc.html `_vals().bins`). */
export const CATEGORIES = ['beauty', 'clothing', 'folk_remedy', 'food', 'tools'] as const;
export type Category = (typeof CATEGORIES)[number];

/** i18n key of each bin label (design L10N). */
export const CATEGORY_KEY: Record<Category, string> = {
  beauty: 'g4folkswipe_beauty',
  clothing: 'g4folkswipe_clothing',
  folk_remedy: 'g4folkswipe_folk_remedy',
  food: 'g4folkswipe_food',
  tools: 'g4folkswipe_tools',
};

export interface FolkItem {
  id: string;
  /** i18n key of the item name (default deck) … */
  labelKey?: string;
  /** … or a ready label (staff content, already in the player's language) */
  label?: string;
  /** key of IMG in frontend/src/assets/manifest.ts (default deck) or an image URL (staff content) */
  img: string;
  /** default deck items without a picture file: drawn as this emoji (big, on the card) */
  emoji?: string;
  category: Category;
}

/**
 * Default deck, used only while staff have entered no items (the real list of plant parts and their folk uses is
 * station content: GDD v0.3 §"พนักงานเปลี่ยนเองได้" station 4, PlantContent.gameItems from
 * card_templates.game_assets.items, see deckFromPlant). First item = the design's (thanaka bark → beauty).
 * Owner, 2026-12-08: with the design item alone every card was the same, so the deck has well-known Thai plants,
 * at least one per bin (pictures: the game sprites, else an emoji); to be checked by the garden's botanist.
 */
export const DEFAULT_DECK: FolkItem[] = [
  { id: 'thanaka_bark', labelKey: 'g4folkswipe_thanaka_bark', img: 'thanaka', category: 'beauty' },
  { id: 'cotton_boll', labelKey: 'g4folkswipe_item_cotton_boll', img: 'boll_open', category: 'clothing' },
  { id: 'horsetail', labelKey: 'g4folkswipe_item_horsetail', img: 'horsetail', category: 'folk_remedy' },
  { id: 'banana', labelKey: 'g4folkswipe_item_banana', img: '', emoji: '🍌', category: 'food' },
  { id: 'bamboo', labelKey: 'g4folkswipe_item_bamboo', img: '', emoji: '🎋', category: 'tools' },
  { id: 'kaffir_lime', labelKey: 'g4folkswipe_item_kaffir_lime', img: '', emoji: '🍋', category: 'beauty' },
  { id: 'indigo', labelKey: 'g4folkswipe_item_indigo', img: '', emoji: '🌿', category: 'clothing' },
  { id: 'aloe', labelKey: 'g4folkswipe_item_aloe', img: '', emoji: '🪴', category: 'folk_remedy' },
  { id: 'rice', labelKey: 'g4folkswipe_item_rice', img: '', emoji: '🌾', category: 'food' },
  { id: 'coconut', labelKey: 'g4folkswipe_item_coconut', img: '', emoji: '🥥', category: 'food' },
  // owner, 2026-12-10 ("the questions repeat"): 15 correct answers out of 10 items had to repeat, so the deck has
  // 23 items (4 to 6 per bin), each with one clear folk use; also to be checked by the garden's botanist
  { id: 'som_poi', labelKey: 'g4folkswipe_item_som_poi', img: '', emoji: '🧴', category: 'beauty' },
  { id: 'soapnut', labelKey: 'g4folkswipe_item_soapnut', img: '', emoji: '🟤', category: 'beauty' },
  { id: 'jute', labelKey: 'g4folkswipe_item_jute', img: '', emoji: '🧶', category: 'clothing' },
  { id: 'jackfruit_heartwood', labelKey: 'g4folkswipe_item_jackfruit_heartwood', img: '', emoji: '🪵', category: 'clothing' },
  { id: 'andrographis', labelKey: 'g4folkswipe_item_andrographis', img: '', emoji: '🌿', category: 'folk_remedy' },
  { id: 'plai', labelKey: 'g4folkswipe_item_plai', img: '', emoji: '🌱', category: 'folk_remedy' },
  { id: 'gotu_kola', labelKey: 'g4folkswipe_item_gotu_kola', img: '', emoji: '🍀', category: 'folk_remedy' },
  { id: 'corn', labelKey: 'g4folkswipe_item_corn', img: '', emoji: '🌽', category: 'food' },
  { id: 'chili', labelKey: 'g4folkswipe_item_chili', img: '', emoji: '🌶️', category: 'food' },
  { id: 'sweet_potato', labelKey: 'g4folkswipe_item_sweet_potato', img: '', emoji: '🍠', category: 'food' },
  { id: 'rattan', labelKey: 'g4folkswipe_item_rattan', img: '', emoji: '🧺', category: 'tools' },
  { id: 'palm_leaf', labelKey: 'g4folkswipe_item_palm_leaf', img: '', emoji: '📜', category: 'tools' },
  { id: 'krajood', labelKey: 'g4folkswipe_item_krajood', img: '', emoji: '🪢', category: 'tools' },
];

/**
 * Staff content (PlantContent.gameItems from card_templates.game_assets.items) → deck; items with an unknown
 * category are skipped. No image → the plant's art, else the default picture. Empty → DEFAULT_DECK.
 */
export function deckFromPlant(plant: Pick<PlantContent, 'gameItems' | 'art'> | null | undefined): FolkItem[] {
  const out: FolkItem[] = [];
  for (const it of plant?.gameItems ?? []) {
    if (!(CATEGORIES as readonly string[]).includes(it.category)) continue;
    out.push({ id: it.id, label: it.label, img: it.image ?? plant?.art ?? DEFAULT_DECK[0].img, category: it.category as Category });
  }
  return out.length ? out : DEFAULT_DECK;
}

export interface Setup {
  categories: Category[];
  items: FolkItem[];
  /** correct swipes for full marks (settings.difficulty.folkswipe.<mode>.items_for_max) */
  target: number;
  seconds: number;
}

/**
 * Active bins for the mode: settings `categories` (3 easy / 5 medium, hard), the deck's own categories first,
 * then filled in design order; shown in design order. Items whose category is not active are left out.
 */
export function setup(params: DifficultyParams, deck: FolkItem[] = DEFAULT_DECK): Setup {
  const n = Math.max(1, Math.min(CATEGORIES.length, Math.round(num(params.categories, 5))));
  const used = CATEGORIES.filter((c) => deck.some((it) => it.category === c));
  const pick = new Set<Category>(used.slice(0, n));
  for (const c of CATEGORIES) if (pick.size < n) pick.add(c);
  const categories = CATEGORIES.filter((c) => pick.has(c));
  const items = deck.filter((it) => pick.has(it.category));
  return {
    categories,
    items: items.length ? items : DEFAULT_DECK.filter((it) => pick.has(it.category)),
    target: Math.max(1, Math.round(num(params.items_for_max, 15))),
    seconds: num(params.seconds, 60),
  };
}

/**
 * Item number i of the run: the deck is dealt in seeded shuffles, one after another (endless, so a player
 * who misses many still gets items until the time runs out). No item shows twice in a row when the deck
 * has more than one.
 */
export function itemAt(items: FolkItem[], i: number, seed: number): FolkItem {
  const len = items.length;
  if (!len) throw new Error('folkswipe: empty deck');
  const block = Math.floor(i / len);
  const order = blockOrder(items, block, seed);
  return order[i % len];
}

function blockOrder(items: FolkItem[], block: number, seed: number): FolkItem[] {
  let order = shuffle(rng(seed * 31 + block * 7919 + 1), items);
  if (block > 0 && items.length > 1) {
    const prevLast = blockOrder(items, block - 1, seed)[items.length - 1];
    if (order[0].id === prevLast.id) order = [...order.slice(1), order[0]];
  }
  return order;
}

export interface PlayState {
  /** index of the item on screen */
  index: number;
  correct: number;
  wrong: number;
  /** correct swipes in a row (shown as ×N in the HUD, does not change the score) */
  streak: number;
  bestStreak: number;
}

export const initialState = (): PlayState => ({ index: 0, correct: 0, wrong: 0, streak: 0, bestStreak: 0 });

/** The player swiped item `item` into `cat`. Every swipe moves on to the next item. */
export function swipe(s: PlayState, item: FolkItem, cat: Category): { state: PlayState; ok: boolean } {
  const ok = item.category === cat;
  const streak = ok ? s.streak + 1 : 0;
  return {
    ok,
    state: {
      index: s.index + 1,
      correct: s.correct + (ok ? 1 : 0),
      wrong: s.wrong + (ok ? 0 : 1),
      streak,
      bestStreak: Math.max(s.bestStreak, streak),
    },
  };
}

export const isDone = (s: PlayState, target: number) => s.correct >= target;

/** Raw score for the step rule (ratio of 15): correct swipes, capped at the full-marks count. */
export const rawScore = (s: PlayState, target: number) => Math.min(s.correct, target);

// ------------------------------------------------------------------ swipe gesture → bin

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Drag shorter than this (px) snaps the card back. */
export const MIN_SWIPE = 60;
/** The release point is pushed further along the drag so a short flick reaches the bins. */
export const FLING = 1.6;

/** A finger this close above the top row (px) already counts as among the bins. */
export const BIN_REACH = 24;

const binAt = (bins: Rect[], x: number, y: number) => bins.findIndex((b) => x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height);
function nearestBin(bins: Rect[], x: number, y: number): number {
  let best = 0, bestD = Infinity;
  bins.forEach((b, i) => {
    const d = Math.hypot(b.left + b.width / 2 - x, b.top + b.height / 2 - y);
    if (d < bestD) {
      best = i;
      bestD = d;
    }
  });
  return best;
}

/**
 * Which bin a drag points at; null when the drag is too short. Owner, 2026-12-10 ("dragging often lands in the
 * wrong box"): the finger decides first. On a bin → that bin; among the bins (in a gap) → the nearest bin to the
 * finger. Only a flick that ends above the bins is pushed along (start + delta × FLING) to reach them.
 */
export function binForDrag(start: { x: number; y: number }, dx: number, dy: number, bins: Rect[]): number | null {
  if (Math.hypot(dx, dy) < MIN_SWIPE || !bins.length) return null;
  const fx = start.x + dx, fy = start.y + dy;
  const under = binAt(bins, fx, fy);
  if (under >= 0) return under;
  if (fy >= Math.min(...bins.map((b) => b.top)) - BIN_REACH) return nearestBin(bins, fx, fy);
  const px = start.x + dx * FLING, py = start.y + dy * FLING;
  const inside = binAt(bins, px, py);
  return inside >= 0 ? inside : nearestBin(bins, px, py);
}

/** Keyboard: arrow keys move the selected bin around the 3-column grid. */
export function moveSelection(sel: number | null, key: string, count: number, cols = 3): number | null {
  if (count <= 0) return null;
  if (sel == null) return ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key) ? 0 : null;
  const delta: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols };
  if (!(key in delta)) return sel;
  const n = sel + delta[key];
  return n < 0 || n >= count ? sel : n;
}

/** The state of the design screenshot: 7/15, ×3 streak, thanaka bark on top, 0:31 left. */
export const designState = (): PlayState => ({ index: 10, correct: 7, wrong: 3, streak: 3, bestStreak: 3 });
export const DESIGN_SECONDS_LEFT = 31;
