import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep, type Mode, type RawResult } from '@bcq/shared';
import { rng } from '../_shared/rng';
import {
  DEFAULT_BANK,
  answer,
  bankFromPlant,
  configFor,
  correctCount,
  designQuiz,
  dots,
  emptyState,
  isDone,
  isRevealed,
  makeQuiz,
  next,
  resultOf,
  shownScore,
  trimChoices,
  type Question,
  type QuizState,
} from './logic';

const D = DEFAULT_SETTINGS.difficulty.fb_quiz;
const stepFor = (raw: RawResult, mode: Mode) => computeStep('fb_quiz', raw, mode, DEFAULT_SETTINGS);
const bank = (n: number, choices = 4): Question[] =>
  Array.from({ length: n }, (_, i) => ({ q: `q${i}`, choices: Array.from({ length: choices }, (_, j) => `q${i}c${j}`), answer: i % choices }));

/** answer every question: right ones by `right(i)` */
function playAll(quiz: Question[], right: (i: number) => boolean | null): QuizState {
  let st = emptyState();
  for (let i = 0; i < quiz.length; i++) {
    const q = quiz[i];
    const r = right(i);
    st = answer(st, quiz, r == null ? null : r ? q.answer : (q.answer + 1) % q.choices.length).st;
    st = next(st, quiz);
  }
  return st;
}

describe('fb_quiz config', () => {
  it('reads the 3 modes from settings', () => {
    expect(configFor(D.easy)).toEqual({ questions: 10, choices: 3, secondsEach: null });
    expect(configFor(D.medium)).toEqual({ questions: 10, choices: 4, secondsEach: 20 });
    expect(configFor(D.hard)).toEqual({ questions: 10, choices: 4, secondsEach: 12 });
  });
  it('falls back to safe values for missing/broken params', () => {
    expect(configFor({})).toEqual({ questions: 10, choices: 4, secondsEach: null });
    expect(configFor({ questions: 0, choices: 1, seconds_each: -3 })).toEqual({ questions: 1, choices: 2, secondsEach: null });
  });
});

describe('fb_quiz bank', () => {
  it('uses the plant quiz (staff content) and skips broken items', () => {
    const b = bankFromPlant({
      quiz: [
        { q: 'ok', choices: ['a', 'b'], answer: 1 },
        { q: '', choices: ['a', 'b'], answer: 0 },
        { q: 'bad answer', choices: ['a', 'b'], answer: 2 },
        { q: 'one choice', choices: ['a'], answer: 0 },
      ],
    });
    expect(b).toEqual([{ q: 'ok', choices: ['a', 'b'], answer: 1 }]);
  });
  it('no quiz at all → the design sample questions (i18n keys)', () => {
    expect(bankFromPlant({})).toBe(DEFAULT_BANK);
    expect(bankFromPlant({ quiz: [] })).toBe(DEFAULT_BANK);
    expect(bankFromPlant(null)).toBe(DEFAULT_BANK);
    expect(DEFAULT_BANK).toHaveLength(2);
    for (const q of DEFAULT_BANK) {
      expect(q.i18n).toBe(true);
      expect(q.choices).toHaveLength(4);
    }
    expect(DEFAULT_BANK[0].choices[DEFAULT_BANK[0].answer]).toBe('fbquiz_bromeliad');
    expect(DEFAULT_BANK[1].choices[DEFAULT_BANK[1].answer]).toBe('bonusquiz_vanilla');
  });
});

describe('fb_quiz choices + order', () => {
  it('keeps the right answer + the first other choices when the mode allows fewer', () => {
    const q: Question = { q: 'x', choices: ['a', 'b', 'c', 'd'], answer: 3 };
    for (let s = 0; s < 20; s++) {
      const t = trimChoices(q, 3, rng(s));
      expect(t.choices).toHaveLength(3);
      expect(t.choices[t.answer]).toBe('d');
      expect([...t.choices].sort()).toEqual(['a', 'b', 'd']);
    }
  });
  it('keeps every choice when the question has fewer than allowed', () => {
    const t = trimChoices({ q: 'x', choices: ['a', 'b'], answer: 0 }, 4, rng(1));
    expect([...t.choices].sort()).toEqual(['a', 'b']);
    expect(t.choices[t.answer]).toBe('a');
  });
  it('deals `questions` questions in a seeded order; the same seed gives the same quiz', () => {
    const cfg = configFor(D.medium);
    const a = makeQuiz(bank(14), cfg, 7);
    expect(a).toHaveLength(10);
    expect(new Set(a.map((q) => q.q)).size).toBe(10);
    expect(makeQuiz(bank(14), cfg, 7)).toEqual(a);
    expect(makeQuiz(bank(14), cfg, 8).map((q) => q.q)).not.toEqual(a.map((q) => q.q));
  });
  it('a short bank gives a shorter quiz (no repeats)', () => {
    expect(makeQuiz(bank(3), configFor(D.medium), 1)).toHaveLength(3);
    const easy = makeQuiz(bank(12), configFor(D.easy), 1);
    expect(easy.every((q) => q.choices.length === 3)).toBe(true);
  });
});

describe('fb_quiz play', () => {
  const quiz = bank(10);
  it('one answer per question, then next', () => {
    let st = emptyState();
    const r = answer(st, quiz, quiz[0].answer);
    expect(r.correct).toBe(true);
    st = r.st;
    expect(isRevealed(st)).toBe(true);
    // a second tap on the same question is ignored
    expect(answer(st, quiz, 0).st).toBe(st);
    expect(shownScore(st, quiz)).toBe(0); // +1 floats first
    st = next(st, quiz);
    expect(st.cur).toBe(1);
    expect(isRevealed(st)).toBe(false);
    expect(shownScore(st, quiz)).toBe(1);
    // next without an answer does nothing
    expect(next(st, quiz)).toBe(st);
  });
  it('time running out = no answer (wrong)', () => {
    const r = answer(emptyState(), quiz, null);
    expect(r.correct).toBe(false);
    expect(r.st.answers).toEqual([null]);
  });
  it('an out-of-range pick counts as no answer', () => {
    expect(answer(emptyState(), quiz, 9).st.answers).toEqual([null]);
  });
  it('dots: right / wrong / current / todo', () => {
    let st = answer(emptyState(), quiz, quiz[0].answer).st;
    st = next(st, quiz);
    st = next(answer(st, quiz, (quiz[1].answer + 1) % 4).st, quiz);
    expect(dots(st, quiz).slice(0, 4)).toEqual(['right', 'wrong', 'current', 'todo']);
  });
  it('ends after the last question', () => {
    const st = playAll(quiz, () => true);
    expect(isDone(st, quiz)).toBe(true);
    expect(correctCount(st, quiz)).toBe(10);
    expect(answer(st, quiz, 0).st).toBe(st);
  });
});

describe('fb_quiz result → step (count, max 10)', () => {
  const quiz = bank(10);
  it('all right in every mode → step 10', () => {
    const st = playAll(quiz, () => true);
    const raw = resultOf(st, quiz, 60000, undefined);
    expect(raw.rawScore).toBe(10);
    expect(raw.extra).toEqual({ questions: 10, answered: 10, wrong: 0, timeouts: 0, time_up: 0 });
    for (const m of ['easy', 'medium', 'hard'] as Mode[]) expect(stepFor(raw, m)).toBe(10);
  });
  it('step = right answers; wrong and timed-out questions score nothing', () => {
    const st = playAll(quiz, (i) => (i < 4 ? true : i < 7 ? false : null));
    const raw = resultOf(st, quiz, 1000, undefined);
    expect(raw.rawScore).toBe(4);
    expect(raw.extra).toMatchObject({ answered: 7, wrong: 3, timeouts: 3, time_up: 0 });
    expect(stepFor(raw, 'medium')).toBe(4);
  });
  it('stopping early (ดูผล) counts only what was answered', () => {
    let st = emptyState();
    st = next(answer(st, quiz, quiz[0].answer).st, quiz);
    const raw = resultOf(st, quiz, 1000, undefined);
    expect(raw.rawScore).toBe(1);
    expect(stepFor(raw, 'hard')).toBe(1);
  });
  it('a short bank cannot reach step 10 (rule max stays 10)', () => {
    const short = bank(2);
    const raw = resultOf(playAll(short, () => true), short, 1000, undefined);
    expect(raw.rawScore).toBe(2);
    expect(raw.extra).toMatchObject({ questions: 2 });
    expect(stepFor(raw, 'easy')).toBe(2);
  });
});

describe('fb_quiz design preset', () => {
  it('question 4 of 10, 3 right so far, the bromeliad question answered right', () => {
    const { quiz, st } = designQuiz();
    expect(quiz).toHaveLength(10);
    expect(st.cur).toBe(3);
    expect(isRevealed(st)).toBe(true);
    expect(shownScore(st, quiz)).toBe(3);
    expect(dots(st, quiz).slice(0, 5)).toEqual(['right', 'right', 'right', 'current', 'todo']);
    expect(quiz[3].choices[st.answers[3]!]).toBe('fbquiz_bromeliad');
  });
});
