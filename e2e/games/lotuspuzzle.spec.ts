// Game Lab e2e · lotuspuzzle (station 6): solve the sliding picture in all 3 modes, the way a player would.
// The Lab's ?seed= makes the scramble reproducible, so the test rebuilds the puzzle with the same logic.ts and
// slides the pieces back along the scramble's undo path (taps on medium/hard, arrow keys on easy).
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { correctRatio, gapOf, gridOf, makePuzzle, newPlay, scrambleOf, tap, type Play } from '../../frontend/src/games/lotuspuzzle/logic';

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';

const puzzleFor = (mode: Mode) => {
  const params = (defaults as any).difficulty.lotuspuzzle[mode];
  const n = gridOf(params);
  return { params, n, pz: makePuzzle(n, SEED, scrambleOf(params, n)) };
};

/** arrow key that slides the piece in `cell` into the gap */
function keyFor(p: Play, cell: number): string {
  const g = gapOf(p.tiles);
  if (g === cell + 1) return 'ArrowRight';
  if (g === cell - 1) return 'ArrowLeft';
  if (g === cell + p.n) return 'ArrowDown';
  return 'ArrowUp';
}

async function expectBoard(page: Page, p: Play) {
  const board = page.getByTestId('lotus-board');
  // every piece sits where logic.ts says (labels carry the piece number)
  for (let i = 0; i < p.tiles.length; i++) {
    const v = p.tiles[i];
    if (v < 0) continue;
    await expect(board.locator(`[data-cell="${i}"]`)).toHaveAttribute('aria-label', new RegExp(`(^|\\D)${v + 1}(\\D|$)`));
  }
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`lotuspuzzle · ${mode} · solves the picture → step 10`, async ({ page }) => {
    const { n, pz } = puzzleFor(mode);
    await page.goto(`/lab/lotuspuzzle?mode=${mode}&seed=${SEED}&lang=th`);
    const board = page.getByTestId('lotus-board');
    await expect(board).toBeVisible();
    await expect(board.getByRole('button')).toHaveCount(n * n - 1);
    let p = newPlay(pz);
    await expectBoard(page, p);
    if (mode === 'easy') await expect(board.locator('[data-cell] span').filter({ hasText: /^\d+$/ })).toHaveCount(n * n - 1);
    for (const cell of pz.solution) {
      if (mode === 'easy') await page.keyboard.press(keyFor(p, cell));
      else await board.locator(`[data-cell="${cell}"]`).click();
      p = tap(p, cell);
    }
    await expect(page.getByRole('status')).toBeVisible(); // "ยอดเยี่ยม!"
    await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 5000 });
    const result = await page.evaluate(() => (window as any).__labResult);
    await expect(page.getByTestId('lab-outcome')).toBeVisible();
    expect(result.extra.solved).toBe(1);
    expect(result.extra.moves).toBe(pz.solution.length);
    expect(result.extra.correct).toBe(1);
    expect(result.extra.grid).toBe(n);
    expect(result.extra.time_up).toBe(0);
    expect(result.step).toBe(10);
  });
}

test('lotuspuzzle · medium · a few moves then "ดูผล" → low step', async ({ page }) => {
  const { pz } = puzzleFor('medium');
  await page.goto(`/lab/lotuspuzzle?mode=medium&seed=${SEED}&lang=th`);
  const board = page.getByTestId('lotus-board');
  await expect(board).toBeVisible();
  let p = newPlay(pz);
  for (const cell of pz.solution.slice(0, 3)) {
    await board.locator(`[data-cell="${cell}"]`).click();
    p = tap(p, cell);
  }
  // a piece far from the gap does not move and is not counted
  const far = p.tiles.findIndex((v, i) => v >= 0 && Math.abs((i % p.n) - (gapOf(p.tiles) % p.n)) + Math.abs(Math.floor(i / p.n) - Math.floor(gapOf(p.tiles) / p.n)) > 1);
  await board.locator(`[data-cell="${far}"]`).click();
  await expectBoard(page, p);
  await page.getByRole('button', { name: 'ดูผล ▶' }).click();
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 5000 });
  const result = await page.evaluate(() => (window as any).__labResult);
  expect(result.extra.solved).toBe(0);
  expect(result.extra.moves).toBe(3);
  expect(result.extra.correct).toBeCloseTo(correctRatio(p.tiles), 3);
  expect(result.step).toBe(Math.floor(correctRatio(p.tiles) * 4));
  expect(result.step).toBeLessThanOrEqual(4);
});
