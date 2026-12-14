// Game Lab e2e · fallback ควิซพฤกษ์ (fb_quiz). The Lab hands the game station 1's sample plant whose quiz has
// 2 questions (frontend/src/lab/labData.ts, copied below); ?seed= makes the order and the choices reproducible, so the
// test rebuilds the quiz with logic.ts and taps (or types) the right answer.
// Only 2 questions → all right = rawScore 2 → step 2 (step_rules.fb_quiz is count with max 10).
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { bankFromPlant, configFor, makeQuiz } from '../../frontend/src/games/fb_quiz/logic';

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';
/** = frontend/src/lab/labData.ts plant().quiz */
const LAB_QUIZ = [
  { q: 'พืชชนิดนี้อยู่สถานีไหน', choices: ['1', '5', '9', '10'], answer: 2 },
  { q: 'ข้อใดเป็นพืชกินแมลง', choices: ['เขนงนายพราน', 'ฝ้าย', 'ถังทอง', 'บัวกระด้ง'], answer: 0 },
];

async function labResult(page: Page) {
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 20_000 });
  await expect(page.getByTestId('lab-outcome')).toBeVisible();
  return page.evaluate(() => (window as any).__labResult);
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`fb_quiz · ${mode} · answers every question right`, async ({ page }) => {
    const cfg = configFor((defaults as any).difficulty.fb_quiz[mode]);
    const quiz = makeQuiz(bankFromPlant({ quiz: LAB_QUIZ }), cfg, SEED);
    await page.goto(`/lab/fb_quiz?mode=${mode}&seed=${SEED}&lang=th`);
    for (const [i, q] of quiz.entries()) {
      await expect(page.getByTestId('fbquiz-question')).toHaveText(q.q);
      await expect(page.getByTestId(/^fbquiz-choice-/)).toHaveCount(Math.min(cfg.choices, 4));
      await expect(page.getByTestId('fbquiz-choice-0')).toHaveText(q.choices[0]);
      // first question with the mouse, the next one with the keyboard (keys 1–4)
      if (i === 0) await page.getByTestId(`fbquiz-choice-${q.answer}`).click();
      else await page.keyboard.press(String(q.answer + 1));
      await expect(page.getByTestId(`fbquiz-choice-${q.answer}`)).toHaveAttribute('aria-pressed', 'true');
    }
    const r = await labResult(page);
    expect(r.rawScore).toBe(quiz.length);
    expect(r.extra).toMatchObject({ questions: quiz.length, answered: quiz.length, wrong: 0, timeouts: 0, time_up: 0 });
    expect(r.step).toBe(Math.floor((quiz.length * 10) / 10));
  });
}

test('fb_quiz · hard · a question runs out of time, the other is answered wrong → step 0', async ({ page }) => {
  test.setTimeout(60_000);
  const cfg = configFor((defaults as any).difficulty.fb_quiz.hard);
  const quiz = makeQuiz(bankFromPlant({ quiz: LAB_QUIZ }), cfg, SEED);
  await page.goto(`/lab/fb_quiz?mode=hard&seed=${SEED}&lang=th`);
  await expect(page.getByTestId('fbquiz-question')).toHaveText(quiz[0].q);
  // wait out the 12 s of question 1: the right answer is shown, then question 2 comes
  await expect(page.getByTestId('fbquiz-question')).toHaveText(quiz[1].q, { timeout: 20_000 });
  await page.getByTestId(`fbquiz-choice-${(quiz[1].answer + 1) % quiz[1].choices.length}`).click();
  const r = await labResult(page);
  expect(r.rawScore).toBe(0);
  expect(r.extra).toMatchObject({ questions: 2, answered: 1, wrong: 1, timeouts: 1, time_up: 0 });
  expect(r.step).toBe(0);
});
