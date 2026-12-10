// Game Lab e2e · แว่นขยาย (explorer_lens). No gyro in the browser → the lens is aimed by dragging or with the arrow
// keys. The game exposes the plant's offset from the lens centre (data-dx / data-dy) and the photos taken
// (data-shots) on [data-testid=lens-root]; the test aims, holds still (or shakes) and reads the Lab's result.
import { expect, test, type Locator, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };

type Mode = 'easy' | 'medium' | 'hard';
const SEED = 4242;

async function offset(root: Locator) {
  return { dx: Number(await root.getAttribute('data-dx')), dy: Number(await root.getAttribute('data-dy')) };
}
const shots = async (root: Locator) => Number(await root.getAttribute('data-shots'));

/** a point on the game's open sky (no button there) */
async function grabPoint(root: Locator) {
  const b = (await root.boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + 130 };
}

/** drag the scene so the plant comes to the lens centre */
async function aimByDrag(page: Page, root: Locator) {
  const { dx, dy } = await offset(root);
  const p = await grabPoint(root);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x - dx, p.y - dy, { steps: 12 });
  await page.mouse.up();
}

/** arrow keys move the lens 10 px (shift: 40 px) */
async function aimByKeys(page: Page, root: Locator) {
  const { dx, dy } = await offset(root);
  const press = async (key: string, px: number) => {
    const big = Math.floor(Math.abs(px) / 40);
    for (let i = 0; i < big; i++) await page.keyboard.press(`Shift+${key}`);
    const small = Math.round((Math.abs(px) - big * 40) / 10);
    for (let i = 0; i < small; i++) await page.keyboard.press(key);
  };
  await press(dx >= 0 ? 'ArrowRight' : 'ArrowLeft', dx);
  await press(dy >= 0 ? 'ArrowDown' : 'ArrowUp', dy);
}

async function labResult(page: Page) {
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 10_000 });
  await expect(page.getByTestId('lab-outcome')).toBeVisible();
  return page.evaluate(() => (window as any).__labResult);
}

async function open(page: Page, mode: Mode) {
  await page.goto(`/lab/explorer_lens?mode=${mode}&seed=${SEED}&lang=th`);
  const root = page.getByTestId('lens-root');
  await expect(root).toBeVisible();
  await expect(root).toHaveAttribute('data-aim', 'drag');
  return root;
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`explorer_lens · ${mode} · aimed and held still → high step`, async ({ page }) => {
    const params = (defaults as any).difficulty.explorer_lens[mode];
    const root = await open(page, mode);
    for (let i = 0; i < params.shots; i++) {
      // the plant starts outside the frame
      const o = await offset(root);
      expect(Math.hypot(o.dx, o.dy)).toBeGreaterThan(40);
      if (mode === 'medium') await aimByKeys(page, root);
      else await aimByDrag(page, root);
      // (the data-* attributes follow on the next animation frame)
      await expect.poll(async () => { const l = await offset(root); return Math.hypot(l.dx, l.dy); }).toBeLessThan(10);
      await expect(root).toHaveAttribute('data-in-frame', '1');
      // hold still: the photo is taken after hold_s seconds
      await expect.poll(() => shots(root), { timeout: params.hold_s * 1000 + 4000 }).toBe(i + 1);
    }
    const r = await labResult(page);
    expect(r.extra.shots).toHaveLength(params.shots);
    expect(r.extra.time_up).toBe(0);
    expect(r.finishedLevels).toBe(params.shots);
    expect(r.step).toBeGreaterThanOrEqual(9);
  });
}

test('explorer_lens · easy · shaking while holding → low step', async ({ page }) => {
  const params = (defaults as any).difficulty.explorer_lens.easy;
  const root = await open(page, 'easy');
  for (let i = 0; i < params.shots; i++) {
    await aimByDrag(page, root);
    const p = await grabPoint(root);
    await page.mouse.move(p.x, p.y);
    await page.mouse.down();
    // ±20 px every ~80 ms (≈ 200 px/s): the plant stays in the frame but the lens is never still
    for (let k = 0; k < 120 && (await shots(root)) <= i; k++) {
      await page.mouse.move(p.x + (k % 2 ? 20 : 0), p.y);
      await page.waitForTimeout(80);
    }
    await page.mouse.up();
    expect(await shots(root)).toBe(i + 1);
  }
  const r = await labResult(page);
  expect(r.extra.shots).toHaveLength(params.shots);
  expect(r.step).toBeLessThanOrEqual(4);
});

test('explorer_lens · "ดูผล" before any photo → step 0', async ({ page }) => {
  const root = await open(page, 'medium');
  await root.getByRole('button', { name: 'ดูผล ▶' }).click();
  const r = await labResult(page);
  expect(r.extra.shots).toEqual([]);
  expect(r.step).toBe(0);
});
