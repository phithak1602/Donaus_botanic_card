// 04 §9 / 03 §6 live-match rules (rules/duel-match.ts). Numbers come from the seed settings or the duel_live defaults.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS as S,
  DUEL_LIVE_DEFAULTS as L,
  afterTurn,
  autoPickSlot,
  botDeckPlan,
  checkDeck,
  deckElements,
  defaultDeckIds,
  duelLiveSettings,
  duelTrophies,
  pickableSlots,
  seededRandom,
  turnOutcome,
} from '../index';

const base = { score: { p1: 0, p2: 0 }, regularTurnsPlayed: 1, suddenTurnsPlayed: 0, lastResult: 'draw' as const, missed: { p1: 0, p2: 0 } };

describe('duel deck (04 §9.1, §9.8)', () => {
  const owned = new Set([1, 2, 3, 4, 5, 6, 9]);
  const duelable = new Set([1, 2, 3, 4, 5, 6]);
  it('pads a short deck with seedlings (null)', () => {
    expect(checkDeck([1, 2], owned, duelable, S.duel)).toEqual({ ok: true, ids: [1, 2, null, null, null] });
  });
  it('rejects too many, duplicates, cards not owned and collect-only cards', () => {
    expect(checkDeck([1, 2, 3, 4, 5, 6], owned, duelable, S.duel)).toMatchObject({ ok: false, code: 'DECK_SIZE' });
    expect(checkDeck([1, 1], owned, duelable, S.duel)).toMatchObject({ ok: false, code: 'DECK_DUPLICATE', card_id: 1 });
    expect(checkDeck([7], owned, duelable, S.duel)).toMatchObject({ ok: false, code: 'DECK_CARD_NOT_OWNED', card_id: 7 });
    expect(checkDeck([9], owned, duelable, S.duel)).toMatchObject({ ok: false, code: 'DECK_CARD_NOT_DUELABLE', card_id: 9 });
  });
  it('allows several seedlings', () => {
    expect(checkDeck([null, null, 3], owned, duelable, S.duel)).toMatchObject({ ok: true });
  });
  it('default deck = strongest cards, seedlings for the rest', () => {
    expect(defaultDeckIds([{ id: 1, atk: 500 }, { id: 2, atk: 900 }], S.duel)).toEqual([2, 1, null, null, null]);
  });
  it('counts elements', () => {
    expect(deckElements([{ element: 'forest' }, { element: 'forest' }, { element: null }])).toEqual({ forest: 2, water: 0, dry: 0, none: 1 });
  });
});

describe('duel picking (04 §9.2, §9.3, §9.6)', () => {
  it('used cards cannot be picked again, except in sudden death', () => {
    expect(pickableSlots([true, false, true, false, false], false)).toEqual([1, 3, 4]);
    expect(pickableSlots([true, true, true, true, true], true)).toEqual([0, 1, 2, 3, 4]);
  });
  it('timeout pick is a random unused card', () => {
    const used = [true, false, true, true, false];
    for (let i = 0; i < 20; i += 1) expect([1, 4]).toContain(autoPickSlot(used, false, seededRandom(i)));
    expect(autoPickSlot([true, true], false, Math.random)).toBe(-1);
    expect(autoPickSlot([true, true], true, () => 0.99)).toBe(1);
  });
  it('seeded random repeats', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('duel turn with forfeits (03 §6)', () => {
  const c = (atk: number, element: 'forest' | 'water' | 'dry' | null = null) => ({ id: 1, atk, element });
  it('habitat bonus +bonus_pct for the side that beats the other', () => {
    const r = turnOutcome(c(1000, 'forest'), c(1150, 'water'), S.duel);
    expect(r).toMatchObject({ p1Atk: Math.floor((1000 * (100 + S.duel.bonus_pct)) / 100), p2Atk: 1150, p1Bonus: true, result: 'p1' });
  });
  it('a forfeiting side loses the turn; both forfeiting = draw', () => {
    expect(turnOutcome(null, c(300), S.duel)).toMatchObject({ p1Atk: 0, p2Atk: 300, result: 'p2' });
    expect(turnOutcome(c(300), null, S.duel)).toMatchObject({ result: 'p1' });
    expect(turnOutcome(null, null, S.duel)).toMatchObject({ result: 'draw' });
  });
});

describe('duel after a turn (04 §9.6)', () => {
  it('first to wins_needed wins', () => {
    expect(afterTurn({ ...base, score: { p1: S.duel.wins_needed, p2: 0 }, regularTurnsPlayed: 3, lastResult: 'p1' }, S.duel, L)).toEqual({
      next: 'finished',
      winner: 'p1',
      reason: 'score',
    });
  });
  it('keeps playing, then sudden death on a tie after all turns', () => {
    expect(afterTurn(base, S.duel, L)).toEqual({ next: 'turn' });
    expect(afterTurn({ ...base, score: { p1: 2, p2: 2 }, regularTurnsPlayed: S.duel.turns }, S.duel, L)).toEqual({ next: 'sudden_death' });
    expect(afterTurn({ ...base, score: { p1: 0, p2: 0 }, regularTurnsPlayed: S.duel.turns }, S.duel, L)).toEqual({ next: 'sudden_death' });
  });
  it('sudden death: first decided turn wins, drawn turns repeat up to the limit', () => {
    const sd = { ...base, score: { p1: 2, p2: 2 }, regularTurnsPlayed: S.duel.turns };
    expect(afterTurn({ ...sd, suddenTurnsPlayed: 1, lastResult: 'p2' }, S.duel, L)).toEqual({ next: 'finished', winner: 'p2', reason: 'score' });
    expect(afterTurn({ ...sd, suddenTurnsPlayed: 1, lastResult: 'draw' }, S.duel, L)).toEqual({ next: 'sudden_death' });
    expect(afterTurn({ ...sd, suddenTurnsPlayed: L.max_sudden_death_turns, lastResult: 'draw' }, S.duel, L)).toEqual({
      next: 'finished',
      winner: null,
      reason: 'sudden_death_limit',
    });
  });
  it('missing missed_turns_to_lose turns loses the match', () => {
    expect(afterTurn({ ...base, missed: { p1: L.missed_turns_to_lose, p2: 0 } }, S.duel, L)).toEqual({ next: 'finished', winner: 'p2', reason: 'disconnect' });
    expect(afterTurn({ ...base, missed: { p1: 1, p2: 0 } }, S.duel, L)).toEqual({ next: 'turn' });
    expect(afterTurn({ ...base, missed: { p1: 9, p2: 9 } }, S.duel, L)).toMatchObject({ winner: null, reason: 'disconnect' });
  });
});

describe('duel bots (04 §9 bots, no GP)', () => {
  const player = [
    { seedling: false, atk: 2000, tier: 'epic' as const },
    { seedling: true, atk: 300, tier: null },
    { seedling: false, atk: 1000, tier: 'common' as const },
  ];
  it('mirrors the player deck: same tiers, ATK × bot_atk_pct, seedlings stay seedlings, distinct plants', () => {
    const plan = botDeckPlan(player, 'hard', 10, L, S.duel, seededRandom(7));
    expect(plan[0]).toMatchObject({ seedling: false, tier: 'epic', atk: Math.floor((2000 * L.bot_atk_pct.hard) / 100) });
    expect(plan[1]).toEqual({ seedling: true, atk: S.duel.borrowed_atk, tier: null, plantIndex: null });
    expect(plan[2].atk).toBe(Math.floor((1000 * L.bot_atk_pct.hard) / 100));
    expect(plan[0].plantIndex).not.toBe(plan[2].plantIndex);
    expect(botDeckPlan(player, 'hard', 10, L, S.duel, seededRandom(7))).toEqual(plan);
  });
});

describe('duel trophies (DuelHistory)', () => {
  const m = (result: 'win' | 'lose' | 'draw', bot_level: 'easy' | 'hard' | null = null, ended_at = 't') => ({ result, bot_level, ended_at });
  it('first win, beat the hard bot, 3 wins in a row', () => {
    expect(duelTrophies([])).toEqual({ first_win: null, beat_hard_bot: null, win_streak_3: null });
    const t = duelTrophies([m('lose'), m('win', null, 'a'), m('win', 'hard', 'b'), m('draw'), m('win'), m('win'), m('win', null, 'c')]);
    expect(t).toEqual({ first_win: 'a', beat_hard_bot: 'b', win_streak_3: 'c' });
  });
});

describe('duel_live settings', () => {
  it('falls back to defaults key by key and reports what was missing', () => {
    const r = duelLiveSettings({ reveal_seconds: 1, stickers: [1, 2] });
    expect(r.value.reveal_seconds).toBe(1);
    expect(r.value.stickers).toEqual([1, 2]);
    expect(r.value.result_seconds).toBe(L.result_seconds);
    expect(r.missing).toContain('result_seconds');
    expect(duelLiveSettings(null).value).toEqual(L);
  });
});
