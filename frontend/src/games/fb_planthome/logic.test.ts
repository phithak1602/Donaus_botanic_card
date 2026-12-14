import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep, type GameItem, type Mode, type RawResult } from '@bcq/shared';
import {
  DEFAULT_DECK,
  HABITATS,
  comboOf,
  current,
  deckFromPlant,
  designState,
  drop,
  emptyState,
  isComplete,
  resultOf,
  setup,
  type Habitat,
  type HomeState,
  type PlantCard,
  type Setup,
} from './logic';

const D = DEFAULT_SETTINGS.difficulty.fb_planthome;
const stepFor = (raw: RawResult, mode: Mode) => computeStep('fb_planthome', raw, mode, DEFAULT_SETTINGS);
const item = (id: string, category: string, image: string | null = null): GameItem => ({ id, label: id, image, category });
const DECK: PlantCard[] = [
  { id: 'a', label: 'a', img: 'x', habitat: 'desert' },
  { id: 'b', label: 'b', img: 'x', habitat: 'wetland' },
  { id: 'c', label: 'c', img: 'x', habitat: 'highland' },
  { id: 'd', label: 'd', img: 'x', habitat: 'rainforest' },
];
const wrongFor = (s: Setup, h: Habitat) => s.habitats.find((x) => x !== h)!;

function playAll(s: Setup, right: (i: number) => boolean): HomeState {
  let st = emptyState();
  for (let i = 0; i < s.deal.length; i++) {
    const c = current(st, s)!;
    st = drop(st, s, right(i) ? c.habitat : wrongFor(s, c.habitat)).st;
  }
  return st;
}

describe('fb_planthome deck', () => {
  it('default deck = the design sample only (ถังทอง → ทะเลทราย)', () => {
    expect(DEFAULT_DECK).toEqual([{ id: 'golden_barrel', labelKey: 'common_golden_barrel_cactus', img: 'card_golden_barrel', habitat: 'desert' }]);
    expect(deckFromPlant(null)).toBe(DEFAULT_DECK);
    expect(deckFromPlant({ art: null, gameItems: [] })).toBe(DEFAULT_DECK);
  });
  it('staff items (gameItems, category = habitat) replace it; unknown categories skipped; no image → art', () => {
    const d = deckFromPlant({ art: 'art.webp', gameItems: [item('x', 'desert', 'x.webp'), item('y', 'ocean'), item('z', 'wetland')] });
    expect(d).toEqual([
      { id: 'x', label: 'x', img: 'x.webp', habitat: 'desert' },
      { id: 'z', label: 'z', img: 'art.webp', habitat: 'wetland' },
    ]);
    expect(deckFromPlant({ art: null, gameItems: [item('z', 'wetland')] })[0].img).toBe('card_golden_barrel');
    expect(deckFromPlant({ art: null, gameItems: [item('y', 'ocean')] })).toBe(DEFAULT_DECK);
  });
});

describe('fb_planthome setup', () => {
  it('reads the 3 modes from settings', () => {
    const e = setup(D.easy, DECK, 1);
    expect([e.seconds, e.deal.length, e.habitats.length]).toEqual([90, 8, 3]);
    const m = setup(D.medium, DECK, 1);
    expect([m.seconds, m.deal.length, m.habitats]).toEqual([60, 10, [...HABITATS]]);
    const h = setup(D.hard, DECK, 1);
    expect([h.seconds, h.deal.length, h.habitats.length]).toEqual([45, 10, 4]);
  });
  it('3 habitats: the deck habitats first, then design order; shown in design order; other cards left out', () => {
    const s = setup({ plants: 8, habitats: 3 }, DECK.slice(0, 3), 3);
    expect(s.habitats).toEqual(['desert', 'wetland', 'highland']);
    expect(s.deal.every((c) => s.habitats.includes(c.habitat))).toBe(true);
    const def = setup(D.easy, DEFAULT_DECK, 3);
    expect(def.habitats).toEqual(['rainforest', 'desert', 'wetland']);
    expect(def.deal).toHaveLength(8);
    expect(def.deal.every((c) => c.id === 'golden_barrel')).toBe(true);
  });
  it('deals every card once per pass, seeded, never the same card twice in a row', () => {
    const s = setup({ plants: 10, habitats: 4 }, DECK, 9);
    expect(new Set(s.deal.slice(0, 4).map((c) => c.id)).size).toBe(4);
    for (let i = 1; i < s.deal.length; i++) expect(s.deal[i].id).not.toBe(s.deal[i - 1].id);
    expect(setup({ plants: 10, habitats: 4 }, DECK, 9)).toEqual(s);
  });
  it('safe defaults for missing params', () => {
    const s = setup({}, DECK, 1);
    expect([s.seconds, s.deal.length, s.habitats.length]).toEqual([60, 10, 4]);
  });
});

describe('fb_planthome play', () => {
  const s = setup(D.medium, DECK, 5);
  it('right drop: +1 and streak; wrong drop uses the card up and breaks the streak', () => {
    let st = emptyState();
    const c0 = current(st, s)!;
    let r = drop(st, s, c0.habitat);
    expect(r.outcome).toBe('right');
    st = r.st;
    st = drop(st, s, current(st, s)!.habitat).st;
    expect(comboOf(st)).toBe(2);
    const c2 = current(st, s)!;
    r = drop(st, s, wrongFor(s, c2.habitat));
    expect(r.outcome).toBe('wrong');
    expect(r.st).toMatchObject({ i: 3, correct: 2, wrong: 1, streak: 0, bestStreak: 2 });
    expect(comboOf(r.st)).toBe(0);
  });
  it('a habitat not on screen is ignored', () => {
    const e = setup({ plants: 4, habitats: 3 }, DECK, 1);
    const off = HABITATS.find((h) => !e.habitats.includes(h))!;
    const st = emptyState();
    expect(drop(st, e, off)).toEqual({ st, outcome: 'ignored' });
  });
  it('ends after the last card; later drops are ignored', () => {
    const st = playAll(s, () => true);
    expect(isComplete(st, s)).toBe(true);
    expect(current(st, s)).toBeNull();
    expect(drop(st, s, 'desert').outcome).toBe('ignored');
  });
});

describe('fb_planthome result → step (ratio of plants)', () => {
  it('all right → step 10 in every mode', () => {
    for (const m of ['easy', 'medium', 'hard'] as Mode[]) {
      const s = setup(D[m], DECK, 2);
      const raw = resultOf(playAll(s, () => true), s, 30000, false, undefined);
      expect(raw.rawScore).toBe(s.deal.length);
      expect(raw.extra).toMatchObject({ plants: s.deal.length, wrong: 0, time_up: 0 });
      expect(stepFor(raw, m)).toBe(10);
    }
  });
  it('step = round(right ÷ plants × 10): easy 5 of 8 → 6, medium 3 of 10 → 3', () => {
    const e = setup(D.easy, DECK, 2);
    expect(stepFor(resultOf(playAll(e, (i) => i < 5), e, 1, false, undefined), 'easy')).toBe(6);
    const m = setup(D.medium, DECK, 2);
    const raw = resultOf(playAll(m, (i) => i < 3), m, 1, false, undefined);
    expect(raw.extra).toMatchObject({ correct: 3, wrong: 7 });
    expect(stepFor(raw, 'medium')).toBe(3);
  });
  it('time up part way: cards not placed count as not right', () => {
    const m = setup(D.hard, DECK, 2);
    let st = emptyState();
    for (let i = 0; i < 4; i++) st = drop(st, m, current(st, m)!.habitat).st;
    const raw = resultOf(st, m, 45000, true, undefined);
    expect(raw.extra).toMatchObject({ time_up: 1, correct: 4 });
    expect(stepFor(raw, 'hard')).toBe(4);
  });
});

describe('fb_planthome design preset', () => {
  it('5/10 right, x2, 0:27, ถังทอง heading to ทะเลทราย', () => {
    const d = designState();
    expect(d.setup.habitats).toEqual(['rainforest', 'desert', 'wetland', 'highland']);
    expect(d.st.correct).toBe(5);
    expect(comboOf(d.st)).toBe(2);
    expect(d.left).toBe(27);
    expect(current(d.st, d.setup)!.habitat).toBe(d.hot);
  });
});
