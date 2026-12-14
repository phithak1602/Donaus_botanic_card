// Game Lab e2e · pipes (station 5): play every level to the end in all 3 modes, the way a player would.
// The Lab's ?seed= makes the levels reproducible, so the test rebuilds each puzzle with the same logic.ts
// and taps the tile the hint points at until the water reaches the cup.
import { expect, test } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { flow, gridForLevel, hintTile, makePuzzle, tap } from '../../frontend/src/games/pipes/logic';

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`pipes · ${mode} · plays all levels to the end`, async ({ page }) => {
    const params = (defaults as any).difficulty.pipes[mode];
    await page.goto(`/lab/pipes?mode=${mode}&seed=${SEED}&lang=th`);
    const grid = page.getByRole('grid');
    await expect(grid).toBeVisible();
    for (let level = 0; level < params.levels; level++) {
      const n = gridForLevel(params, level);
      await expect(grid.getByRole('button')).toHaveCount(n * n);
      let puzzle = makePuzzle(n, SEED + level);
      for (let guard = 0; guard < 100 && !flow(puzzle).solved; guard++) {
        const i = hintTile(puzzle);
        if (i == null) break;
        await grid.getByRole('button').nth(i).click();
        puzzle = tap(puzzle, i);
      }
      expect(flow(puzzle).solved).toBe(true);
      if (level + 1 < params.levels) {
        // "ผ่านด่าน" shows for a moment and taps are ignored until the next level is on screen
        await expect(page.getByRole('status')).toBeVisible();
        await expect(page.getByRole('status')).toBeHidden();
      }
    }
    await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 5000 });
    const result = await page.evaluate(() => (window as any).__labResult);
    await expect(page.getByTestId('lab-outcome')).toBeVisible();
    expect(result.finishedLevels).toBe(params.levels);
    expect(result.extra.time_up).toBe(0);
    expect(result.step).toBeGreaterThanOrEqual(0);
  });
}
