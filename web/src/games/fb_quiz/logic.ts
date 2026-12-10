// Fallback (any station) · ควิซพฤกษ์ 10 ข้อ: pure rules (no DOM). Questions come from the same bank as the card bonus
// quiz (docs/05 row FBQuiz): PlantContent.quiz, sent in the station brief when the station's fallback game is fb_quiz.
// One answer per question; a question whose time runs out (medium/hard `seconds_each`) counts as not answered.
// rawScore = questions answered correctly (shared/src/rules/steps/fb_quiz.ts: step = count, max 10).
import type { DifficultyParams, PlantContent, QuizItem, RawResult } from '@bcq/shared';
import { num, rng, shuffle } from '../_shared/rng';

export interface QuizConfig {
  questions: number;
  choices: number;
  /** null = no time limit per question (easy) */
  secondsEach: number | null;
}

export function configFor(params: DifficultyParams): QuizConfig {
  const p = (params ?? {}) as Record<string, unknown>;
  const each = num(p.seconds_each, 0);
  return {
    questions: Math.max(1, Math.floor(num(p.questions, 10))),
    choices: Math.max(2, Math.floor(num(p.choices, 4))),
    secondsEach: each > 0 ? each : null,
  };
}

/** A question as the game shows it. `i18n` = q / choices are i18n keys (default bank), else ready text (staff content). */
export interface Question {
  q: string;
  choices: string[];
  answer: number;
  i18n?: boolean;
}

/**
 * Used only when the brief carries no quiz at all (e.g. Game Lab without content): the two sample questions the
 * designs show (FBQuiz: which plant stores water in its leaf cup → bromeliad; BonusQuiz: Siamese vanilla is related
 * to → vanilla). No other questions are made up: the real bank is the cards' bonus quiz entered by staff.
 */
export const DEFAULT_BANK: Question[] = [
  {
    q: 'fbquiz_which_plant_stores_water_in_its',
    choices: ['fbquiz_bromeliad', 'common_golden_barrel_cactus', 'fbquiz_cotton', 'common_siamese_vanilla'],
    answer: 0,
    i18n: true,
  },
  {
    q: 'bonusquiz_siamese_vanilla_is_related_to',
    choices: ['bonusquiz_vanilla', 'bonusquiz_pepper', 'bonusquiz_betel', 'bonusquiz_coffee'],
    answer: 0,
    i18n: true,
  },
];

const valid = (x: QuizItem | null | undefined): x is QuizItem =>
  !!x &&
  typeof x.q === 'string' &&
  x.q.trim() !== '' &&
  Array.isArray(x.choices) &&
  x.choices.length >= 2 &&
  Number.isInteger(x.answer) &&
  x.answer >= 0 &&
  x.answer < x.choices.length;

/** PlantContent.quiz (broken items skipped) → bank; nothing usable → DEFAULT_BANK. */
export function bankFromPlant(plant: Pick<PlantContent, 'quiz'> | null | undefined): Question[] {
  const out: Question[] = [];
  for (const it of plant?.quiz ?? []) if (valid(it)) out.push({ q: it.q, choices: it.choices.map(String), answer: it.answer });
  return out.length ? out : DEFAULT_BANK;
}

/**
 * Cut a question down to `n` choices: the right answer + the first other choices (in the order staff entered them),
 * then the shown order is shuffled with the seed. Fewer choices than `n` → all of them.
 */
export function trimChoices(q: Question, n: number, r: () => number): Question {
  const idx = q.choices.map((_, i) => i);
  const others = idx.filter((i) => i !== q.answer).slice(0, Math.max(1, n - 1));
  const keep = shuffle(r, [q.answer, ...others]);
  return { ...q, choices: keep.map((i) => q.choices[i]), answer: keep.indexOf(q.answer) };
}

/** The questions of one play: the bank in a seeded order, at most `questions` of them (fewer when the bank is short). */
export function makeQuiz(bank: Question[], cfg: QuizConfig, seed: number): Question[] {
  const r = rng(seed);
  return shuffle(r, bank)
    .slice(0, cfg.questions)
    .map((q) => trimChoices(q, cfg.choices, r));
}

/** per question: index picked, null = time ran out, undefined = not reached yet */
export type Answer = number | null;

export interface QuizState {
  /** index of the question on screen */
  cur: number;
  answers: Answer[];
}

export const emptyState = (): QuizState => ({ cur: 0, answers: [] });

/** The current question is answered (or timed out) and waits for `next`. */
export const isRevealed = (st: QuizState) => st.answers.length > st.cur;
export const isDone = (st: QuizState, quiz: Question[]) => st.cur >= quiz.length;

/** Pick a choice (or `null` = time ran out). Ignored when the question already has an answer. */
export function answer(st: QuizState, quiz: Question[], pick: number | null): { st: QuizState; correct: boolean } {
  if (isDone(st, quiz) || isRevealed(st)) return { st, correct: false };
  const q = quiz[st.cur];
  const p = pick != null && Number.isInteger(pick) && pick >= 0 && pick < q.choices.length ? pick : null;
  return { st: { ...st, answers: [...st.answers, p] }, correct: p === q.answer };
}

/** After the reveal: go to the next question (cur === quiz.length → the quiz is over). */
export function next(st: QuizState, quiz: Question[]): QuizState {
  if (!isRevealed(st) || isDone(st, quiz)) return st;
  return { ...st, cur: st.cur + 1 };
}

export const correctCount = (st: QuizState, quiz: Question[]) => st.answers.filter((a, i) => a != null && quiz[i] && a === quiz[i].answer).length;

export type DotState = 'right' | 'wrong' | 'current' | 'todo';
export function dots(st: QuizState, quiz: Question[]): DotState[] {
  return quiz.map((q, i) => {
    if (i === st.cur) return 'current';
    if (i < st.answers.length) return st.answers[i] === q.answer ? 'right' : 'wrong';
    return 'todo';
  });
}

/** HUD score: right answers of the questions already left behind (the current one's +1 floats up first). */
export const shownScore = (st: QuizState, quiz: Question[]) =>
  st.answers.slice(0, st.cur).filter((a, i) => a != null && a === quiz[i].answer).length;

export function resultOf(st: QuizState, quiz: Question[], durationMs: number, events: RawResult['events']): RawResult {
  const answered = st.answers.filter((a) => a != null).length;
  return {
    rawScore: correctCount(st, quiz),
    durationMs: Math.round(durationMs),
    events,
    extra: {
      questions: quiz.length,
      answered,
      wrong: answered - correctCount(st, quiz),
      timeouts: st.answers.filter((a) => a === null).length,
      // no clock for the whole quiz: only single questions run out of time (counted in `timeouts`)
      time_up: 0,
    },
  };
}

// ------------------------------------------------------------------ design preset (visual test)

/** The design: question 4 of 10 (3 right so far) is the bromeliad question, answered right, 0:12 of 20 s left. */
export function designQuiz(): { quiz: Question[]; st: QuizState } {
  const quiz = Array.from({ length: 10 }, () => DEFAULT_BANK[0]);
  return { quiz, st: { cur: 3, answers: [0, 0, 0, 0] } };
}
