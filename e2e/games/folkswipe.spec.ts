// Game Lab e2e · folkswipe (station 4): sort plant parts into folk-use bins until full marks, in all 3 modes,
// the way a player would (flick the card, tap a bin, or press 1–5). The Lab's ?seed= makes the deal
// reproducible, so the test rebuilds the deck with the same logic.ts and knows the right bin of every item.
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { itemAt, setup } from '../../frontend/src/games/folkswipe/logic';

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';

const bins = (page: Page) => page.getByRole('group').getByRole('button');

async function flick(page: Page, bin: number) {
  const card = await page.getByTestId('folk-card').boundingBox();
  const target = await bins(page).nth(bin).boundingBox();
  if (!card || !target) throw new Error('no card / bin');
  const x0 = card.x + card.width / 2, y0 = card.y + card.height / 2;
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  const x1 = target.x + target.width / 2, y1 = target.y + target.height / 2;
  // drag the card onto the bin and let go there: the bin under the finger wins (owner, 2026-12-10, logic.ts
  // binForDrag), whatever row it is in
  for (let k = 1; k <= 8; k++) await page.mouse.move(x0 + ((x1 - x0) * k) / 8, y0 + ((y1 - y0) * k) / 8);
  await page.mouse.up();
}

/** Put item `i` into `bin` with the input method of the turn: flick, tap, or keyboard digit. */
async function play(page: Page, i: number, bin: number) {
  await expect(page.getByTestId('folk-card')).toHaveAttribute('data-state', 'ready');
  // a new card enters with the 0.25 s "pop" (scale 0 → 1): act once it is full size, as a player who sees it
  // (a flick that starts while it is still scale 0 presses beside the card and is ignored)
  await expect.poll(async () => (await page.getByTestId('folk-card').boundingBox())?.width ?? 0).toBeGreaterThan(200);
  if (i % 3 === 0) await flick(page, bin);
  else if (i % 3 === 1) await bins(page).nth(bin).click();
  else await page.keyboard.press(String(bin + 1));
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`folkswipe · ${mode} · 15 right = full marks`, async ({ page }) => {
    const params = (defaults as any).difficulty.folkswipe[mode];
    const game = setup(params);
    await page.goto(`/lab/folkswipe?mode=${mode}&seed=${SEED}&lang=th`);
    await expect(bins(page)).toHaveCount(game.categories.length);
    for (let i = 0; i < game.target; i++) {
      const item = itemAt(game.items, i, SEED);
      await play(page, i, game.categories.indexOf(item.category));
      if (i + 1 < game.target) await expect(page.getByText(`${i + 1}/${game.target}`)).toBeVisible();
    }
    await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 5000 });
    const result = await page.evaluate(() => (window as any).__labResult);
    await expect(page.getByTestId('lab-outcome')).toBeVisible();
    expect(result.rawScore).toBe(15);
    expect(result.extra).toMatchObject({ correct: 15, wrong: 0, time_up: 0, categories: game.categories.length });
    expect(result.step).toBe(10);
  });
}

test('folkswipe · hard · every answer wrong until the time runs out = step 0', async ({ page }) => {
  test.setTimeout(150_000);
  const params = (defaults as any).difficulty.folkswipe.hard;
  const game = setup(params);
  await page.goto(`/lab/folkswipe?mode=hard&seed=${SEED}&lang=th`);
  await expect(bins(page)).toHaveCount(game.categories.length);
  const timeUp = page.getByRole('button', { name: 'ดูผล', exact: true });
  let swipes = 0;
  for (let i = 0; !(await timeUp.isVisible()); i++) {
    const right = game.categories.indexOf(itemAt(game.items, i, SEED).category);
    const card = page.getByTestId('folk-card');
    if ((await card.getAttribute('data-state').catch(() => null)) !== 'ready') {
      await page.waitForTimeout(100);
      i--;
      continue;
    }
    await bins(page).nth((right + 1) % game.categories.length).click({ timeout: 2000 }).catch(() => undefined);
    swipes++;
  }
  await timeUp.dispatchEvent('click'); // the overlay button pulses forever (never "stable" for click())
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 5000 });
  const result = await page.evaluate(() => (window as any).__labResult);
  expect(swipes).toBeGreaterThan(5);
  expect(result.rawScore).toBe(0);
  expect(result.extra.correct).toBe(0);
  expect(result.extra.wrong).toBeGreaterThan(5);
  expect(result.extra.time_up).toBe(1);
  expect(result.step).toBe(0);
});
