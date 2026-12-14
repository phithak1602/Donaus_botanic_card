// Game Lab e2e · rootmaze (station 7): drag the root through all 3 mazes in every mode, the way a player would.
// The Lab's ?seed= makes the mazes reproducible, so the test rebuilds each maze with the same logic.ts, follows its
// safe route with the mouse held down, and on hard waits beside each sliding pebble until it has moved away.
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { makeMaze, solution, type Maze, type Pt } from '../../frontend/src/games/rootmaze/logic';

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';

async function moverClear(page: Page, i: number, x: number, w: number) {
  // the pebble's collision box is [x+3, x+w-3]; keep 30 px between it and the root tip (radius 4)
  await expect
    .poll(
      async () => {
        const mx = Number(await page.locator(`image[data-mover="${i}"]`).getAttribute('x'));
        const gap = Math.max(mx + 3 - (x + 4), x - 4 - (mx + w - 3));
        return gap >= 30;
      },
      { intervals: [10], timeout: 10_000 },
    )
    .toBe(true);
}

async function playLevel(page: Page, maze: Maze) {
  const svg = page.getByRole('application');
  const m = await svg.evaluate((el) => {
    const c = (el as SVGSVGElement).getScreenCTM()!;
    return { a: c.a, b: c.b, c: c.c, d: c.d, e: c.e, f: c.f };
  });
  const toPage = (p: Pt) => ({ x: m.a * p.x + m.c * p.y + m.e, y: m.b * p.x + m.d * p.y + m.f });
  const go = async (p: Pt) => {
    const q = toPage(p);
    await page.mouse.move(q.x, q.y);
  };
  const route = solution(maze);
  await go(route[0]);
  await page.mouse.down();
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i];
    // pebbles whose band this (downward) leg crosses
    const cross =
      a.x === b.x
        ? maze.movers
            .map((mv, k) => ({ mv, k }))
            .filter(({ mv }) => a.x >= mv.lo - 10 && a.x <= mv.hi + mv.w + 10 && mv.y > a.y && mv.y + mv.h < b.y)
            .sort((p, q) => p.mv.y - q.mv.y)
        : [];
    let from = a;
    const stepTo = async (to: Pt) => {
      const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 6));
      for (let k = 1; k <= n; k++) await go({ x: from.x + ((to.x - from.x) * k) / n, y: from.y + ((to.y - from.y) * k) / n });
      from = to;
    };
    for (const { mv, k } of cross) {
      await stepTo({ x: a.x, y: mv.y - 4 }); // just above the band (safe)
      await moverClear(page, k, a.x, mv.w);
      await go({ x: a.x, y: mv.y + mv.h + 4 }); // dart across while it is away
      from = { x: a.x, y: mv.y + mv.h + 4 };
    }
    await stepTo(b);
  }
  await page.mouse.up();
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`rootmaze · ${mode} · plays all levels to the end`, async ({ page }) => {
    const params = (defaults as any).difficulty.rootmaze[mode];
    await page.goto(`/lab/rootmaze?mode=${mode}&seed=${SEED}&lang=th`);
    await expect(page.getByRole('application')).toBeVisible();
    for (let level = 0; level < params.levels; level++) {
      await playLevel(page, makeMaze(params, level, SEED + level));
      // "ผ่านด่าน" shows for a moment and the next maze replaces it
      await expect(page.getByRole('status')).toBeVisible();
      if (level + 1 < params.levels) await expect(page.getByRole('status')).toBeHidden();
    }
    await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 5000 });
    const result = await page.evaluate(() => (window as any).__labResult);
    await expect(page.getByTestId('lab-outcome')).toBeVisible();
    expect(result.finishedLevels).toBe(params.levels);
    expect(result.livesLeft).toBe(params.hearts);
    expect(result.extra.time_up).toBe(0);
    expect(result.extra.timeLeft).toBeGreaterThan(0);
    expect(result.step).toBeGreaterThanOrEqual(8);
    console.log(`rootmaze ${mode}: step ${result.step}, timeLeft ${result.extra.timeLeft}s, hearts ${result.livesLeft}/${params.hearts}`);
  });
}

test('rootmaze · medium · hitting a rock or lifting the finger costs a heart; out of hearts ends the game', async ({ page }) => {
  const params = (defaults as any).difficulty.rootmaze.medium;
  await page.goto(`/lab/rootmaze?mode=medium&seed=${SEED}&lang=th`);
  const svg = page.getByRole('application');
  await expect(svg).toBeVisible();
  const maze = makeMaze(params, 0, SEED);
  const row = maze.rows[0];
  const rockX = row.gapL > 60 ? row.gapL - 30 : row.gapR + 30; // a rock of the first row
  const m = await svg.evaluate((el) => {
    const c = (el as SVGSVGElement).getScreenCTM()!;
    return { a: c.a, d: c.d, e: c.e, f: c.f };
  });
  const at = (x: number, y: number) => ({ x: m.a * x + m.e, y: m.d * y + m.f });
  const lives = page.getByLabel(/ชีวิตเหลือ/);
  const start = at(maze.start.x, maze.start.y);
  // 1) drag into a rock
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  for (let k = 1; k <= 10; k++) {
    const p = at(maze.start.x + ((rockX - maze.start.x) * k) / 10, maze.start.y + (40 * k) / 10);
    await page.mouse.move(p.x, p.y);
  }
  await page.mouse.up();
  await expect(lives).toHaveAttribute('aria-label', /2/);
  if (process.env.RM_SHOT) await page.screenshot({ path: process.env.RM_SHOT });
  // 2) pick the root up and lift the finger, twice
  for (const left of [1, 0]) {
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x, start.y + 5);
    await page.mouse.up();
    if (left) await expect(lives).toHaveAttribute('aria-label', new RegExp(String(left)));
  }
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 5000 });
  const result = await page.evaluate(() => (window as any).__labResult);
  expect(result).toMatchObject({ finishedLevels: 0, livesLeft: 0, step: 0 });
  expect(result.extra).toMatchObject({ time_up: 0, misses: 3, hits: 1, lifts: 2 });
});
