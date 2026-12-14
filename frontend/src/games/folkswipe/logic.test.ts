import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep } from '@bcq/shared';
import {
  CATEGORIES,
  DEFAULT_DECK,
  MIN_SWIPE,
  binForDrag,
  designState,
  initialState,
  isDone,
  itemAt,
  moveSelection,
  rawScore,
  setup,
  swipe,
  type FolkItem,
} from './logic';

const P = DEFAULT_SETTINGS.difficulty.folkswipe;
const deck: FolkItem[] = [
  { id: 'a', label: 'A', img: 'x', category: 'beauty' },
  { id: 'b', label: 'B', img: 'x', category: 'food' },
  { id: 'c', label: 'C', img: 'x', category: 'tools' },
  { id: 'd', label: 'D', img: 'x', category: 'clothing' },
];

describe('folkswipe setup', () => {
  it('reads the 3 modes from settings: 3 / 5 / 5 bins, 15 correct for full marks', () => {
    const e = setup(P.easy), m = setup(P.medium), h = setup(P.hard);
    expect(e.categories).toEqual(['beauty', 'clothing', 'folk_remedy']);
    expect(m.categories).toEqual([...CATEGORIES]);
    expect(h.categories).toEqual([...CATEGORIES]);
    expect([e.target, m.target, h.target]).toEqual([15, 15, 15]);
    expect([e.seconds, m.seconds, h.seconds]).toEqual([P.easy.seconds, P.medium.seconds, P.hard.seconds]);
  });
  it('keeps the categories the deck uses, in design order, and drops items of hidden bins', () => {
    const s = setup({ categories: 3 }, deck);
    expect(s.categories).toEqual(['beauty', 'clothing', 'food']);
    expect(s.items.map((i) => i.id)).toEqual(['a', 'b', 'd']);
    expect(setup({ categories: 5 }, deck.slice(1, 3)).categories).toEqual([...CATEGORIES]);
    expect(setup({ categories: 2 }, deck).categories).toEqual(['beauty', 'clothing']);
  });
  it('clamps odd settings', () => {
    expect(setup({ categories: 9 }).categories.length).toBe(5);
    expect(setup({ categories: 0 }).categories.length).toBe(1);
    expect(setup({}).target).toBe(15);
    expect(setup({ items_for_max: 0 }).target).toBe(1);
  });
  it('default deck: the design item first, then different items for every bin', () => {
    expect(DEFAULT_DECK[0]).toEqual({ id: 'thanaka_bark', labelKey: 'g4folkswipe_thanaka_bark', img: 'thanaka', category: 'beauty' });
    expect(new Set(DEFAULT_DECK.map((it) => it.id)).size).toBe(DEFAULT_DECK.length);
    for (const c of CATEGORIES) expect(DEFAULT_DECK.some((it) => it.category === c)).toBe(true);
    for (const it of DEFAULT_DECK) expect(!!it.img || !!it.emoji).toBe(true);
    // easy = 3 bins: only the items of those bins, several of them (owner: every card was the same)
    const easy = setup(P.easy);
    expect(easy.items.every((it) => easy.categories.includes(it.category))).toBe(true);
    expect(easy.items.length).toBeGreaterThanOrEqual(5);
    expect(setup(P.hard).items).toEqual(DEFAULT_DECK);
  });
  it('the default deck never shows the same item twice in a row', () => {
    const ids = Array.from({ length: 60 }, (_, i) => itemAt(DEFAULT_DECK, i, 9).id);
    for (let i = 1; i < ids.length; i++) expect(ids[i]).not.toBe(ids[i - 1]);
    // 23 items: a run of 15 answers never shows an item twice (owner, 2026-12-10: "the questions repeat")
    expect(DEFAULT_DECK.length).toBeGreaterThanOrEqual(20);
    expect(new Set(ids.slice(0, 15)).size).toBe(15);
  });
});

describe('folkswipe deck order', () => {
  it('is repeatable per seed and deals every item once per round', () => {
    const a = Array.from({ length: 12 }, (_, i) => itemAt(deck, i, 7).id);
    const b = Array.from({ length: 12 }, (_, i) => itemAt(deck, i, 7).id);
    expect(a).toEqual(b);
    for (let r = 0; r < 3; r++) expect(new Set(a.slice(r * 4, r * 4 + 4)).size).toBe(4);
  });
  it('differs between seeds and never repeats an item back to back', () => {
    const seqs = [1, 2, 3, 4, 5].map((s) => Array.from({ length: 40 }, (_, i) => itemAt(deck, i, s).id).join(''));
    expect(new Set(seqs).size).toBeGreaterThan(1);
    for (const q of seqs) for (let i = 1; i < q.length; i++) expect(q[i]).not.toBe(q[i - 1]);
  });
  it('is endless and works with one item', () => {
    expect(itemAt([DEFAULT_DECK[0]], 500, 1).id).toBe('thanaka_bark');
    expect(() => itemAt([], 0, 1)).toThrow();
  });
});

describe('folkswipe swipes and score', () => {
  it('counts right and wrong, every swipe moves on', () => {
    let s = initialState();
    let r = swipe(s, deck[0], 'beauty');
    expect(r.ok).toBe(true);
    s = r.state;
    r = swipe(s, deck[1], 'beauty');
    expect(r.ok).toBe(false);
    s = r.state;
    expect(s).toEqual({ index: 2, correct: 1, wrong: 1, streak: 0, bestStreak: 1 });
  });
  it('tracks the streak (display only) and the best streak', () => {
    let s = initialState();
    for (const c of ['beauty', 'beauty', 'beauty', 'food', 'beauty'] as const) s = swipe(s, deck[0], c).state;
    expect(s.streak).toBe(1);
    expect(s.bestStreak).toBe(3);
    expect(s.correct).toBe(4);
  });
  it('ends at 15 correct; step = round(correct ÷ 15 × 10) through the shared rule', () => {
    const step = (correct: number) => computeStep('folkswipe', { rawScore: correct, durationMs: 1 }, 'medium', DEFAULT_SETTINGS);
    let s = initialState();
    for (let i = 0; i < 14; i++) {
      const it = itemAt(DEFAULT_DECK, i, 1);
      s = swipe(s, it, it.category).state;
    }
    expect(isDone(s, 15)).toBe(false);
    s = swipe(s, DEFAULT_DECK[0], 'beauty').state;
    expect(isDone(s, 15)).toBe(true);
    expect(rawScore(s, 15)).toBe(15);
    expect(step(rawScore(s, 15))).toBe(10);
    expect(step(7)).toBe(5);
    expect(step(0)).toBe(0);
    expect(rawScore({ ...s, correct: 20 }, 15)).toBe(15);
  });
  it('all wrong = 0', () => {
    let s = initialState();
    for (let i = 0; i < 30; i++) s = swipe(s, DEFAULT_DECK[0], 'tools').state;
    expect(s.correct).toBe(0);
    expect(s.wrong).toBe(30);
    expect(rawScore(s, 15)).toBe(0);
  });
  it('design state = 7/15 with ×3', () => {
    expect(designState()).toMatchObject({ correct: 7, streak: 3 });
  });
});

describe('folkswipe gesture', () => {
  // 3 + 2 grid like the design: bins 116 × 104 at y 420 / 532
  const bins = [0, 1, 2, 3, 4].map((i) => ({ left: 10 + (i % 3) * 124, top: 420 + Math.floor(i / 3) * 112, width: 116, height: 104 }));
  const start = { x: 195, y: 230 };
  it('short drags snap back', () => {
    expect(binForDrag(start, MIN_SWIPE - 1, 0, bins)).toBeNull();
    expect(binForDrag(start, 0, 0, bins)).toBeNull();
    expect(binForDrag(start, 100, 100, [])).toBeNull();
  });
  it('a flick toward a bin picks it', () => {
    expect(binForDrag(start, -80, 140, bins)).toBe(0); // down-left
    expect(binForDrag(start, 0, 140, bins)).toBe(1); // straight down
    expect(binForDrag(start, 80, 140, bins)).toBe(2); // down-right
    expect(binForDrag(start, -70, 330, bins)).toBe(3);
    expect(binForDrag(start, 10, 330, bins)).toBe(4);
  });
  it('the bin under the finger wins over the direction of the drag', () => {
    // finger on bin 0 (125, 450): the old projection (×1.6) went on to bin 3 below
    expect(binForDrag(start, -70, 220, bins)).toBe(0);
    // finger on bin 1 (205, 450), not bin 4
    expect(binForDrag(start, 10, 220, bins)).toBe(1);
  });
  it('a finger in the gap between bins goes to the nearest bin to the finger', () => {
    // the gap between bin 0 (10–126) and bin 1 (134–250): the nearer centre (68 / 192) wins
    expect(binForDrag(start, 128 - 195, 470 - 230, bins)).toBe(0);
    expect(binForDrag(start, 132 - 195, 470 - 230, bins)).toBe(1);
    // between the rows (y 526–530) under bin 1 → bin 1 (top row centre is nearer than the bottom row's)
    expect(binForDrag(start, 0, 527 - 230, bins)).toBe(1);
  });
  it('releases outside every bin go to the nearest one', () => {
    expect(binForDrag(start, 300, 0, bins)).toBe(2);
    expect(binForDrag(start, -300, 0, bins)).toBe(0);
  });
  it('keyboard selection moves around the 3-column grid and stays inside', () => {
    expect(moveSelection(null, 'ArrowRight', 5)).toBe(0);
    expect(moveSelection(null, 'a', 5)).toBeNull();
    expect(moveSelection(0, 'ArrowRight', 5)).toBe(1);
    expect(moveSelection(0, 'ArrowLeft', 5)).toBe(0);
    expect(moveSelection(1, 'ArrowDown', 5)).toBe(4);
    expect(moveSelection(2, 'ArrowDown', 5)).toBe(2);
    expect(moveSelection(4, 'ArrowUp', 5)).toBe(1);
    expect(moveSelection(2, 'ArrowRight', 3)).toBe(2);
    expect(moveSelection(1, 'Enter', 5)).toBe(1);
    expect(moveSelection(1, 'ArrowLeft', 0)).toBeNull();
  });
});

describe('deckFromPlant (staff content)', () => {
  it('maps gameItems with known categories, falls back to plant art, else default deck', async () => {
    const { deckFromPlant, DEFAULT_DECK } = await import('./logic');
    expect(deckFromPlant(null)).toBe(DEFAULT_DECK);
    expect(deckFromPlant({ gameItems: [], art: null })).toBe(DEFAULT_DECK);
    const deck = deckFromPlant({
      art: '/art.webp',
      gameItems: [
        { id: 'a', label: 'เปลือก', image: '/a.webp', category: 'beauty' },
        { id: 'b', label: 'ใบ', image: null, category: 'food' },
        { id: 'c', label: 'x', image: null, category: 'unknown' },
      ],
    });
    expect(deck).toEqual([
      { id: 'a', label: 'เปลือก', img: '/a.webp', category: 'beauty' },
      { id: 'b', label: 'ใบ', img: '/art.webp', category: 'food' },
    ]);
  });
});
