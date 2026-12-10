// Game Lab e2e · cotton (station 3): play both phases to the end in every mode, the way a player would —
// tap the hole 4×, drag the seed into it, hold to water until the gauge is in the "just right" band, then
// catch every bollworm, pull every weed (drag) and pick every open boll. Pest and boll timing come from
// logic.ts (same ?seed=), so the test only needs to react to what is on screen.
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { DIG_TAPS, specFor } from '../../web/src/games/cotton/logic';

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';
const centre = async (page: Page, sel: string) => {
  const b = (await page.locator(sel).first().boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

async function dig(page: Page, misses = 0) {
  const hole = await centre(page, 'button[data-hole]');
  // a miss = a tap on the sky, far from the hole
  for (let i = 0; i < misses; i++) await page.mouse.click(hole.x - 120, hole.y - 150);
  for (let i = 0; i < DIG_TAPS; i++) await page.mouse.click(hole.x, hole.y);
}

async function sowAt(page: Page, to: 'hole' | 'far') {
  await expect(page.locator('button[data-seed]')).toBeVisible();
  const seed = await centre(page, 'button[data-seed]');
  const hole = await centre(page, 'span[data-hole]');
  const end = to === 'hole' ? hole : { x: hole.x + 110, y: hole.y - 180 };
  await page.mouse.move(seed.x, seed.y);
  await page.mouse.down();
  for (let k = 1; k <= 12; k++) await page.mouse.move(seed.x + ((end.x - seed.x) * k) / 12, seed.y + ((end.y - seed.y) * k) / 12);
  await page.mouse.up();
}

/** hold on the field until the gauge reaches `target` (0..1), then let go and press "ระยะต่อไป ▶" */
async function water(page: Page, target: number) {
  const meter = page.getByRole('meter');
  await expect(meter).toBeVisible();
  const at = await centre(page, 'img[src*="bg_cottonsoil"]');
  await page.mouse.move(at.x, at.y + 120);
  await page.mouse.down();
  await page.waitForFunction((v) => Number(document.querySelector('[role="meter"]')?.getAttribute('data-level')) >= v, target, { polling: 'raf', timeout: 10_000 });
  await page.mouse.up();
  const level = Number(await meter.getAttribute('data-level'));
  await page.getByRole('button', { name: 'ระยะต่อไป ▶' }).click();
  return level;
}

/** react to the care phase until the game ends: worms (tap), weeds (drag), open bolls (tap) */
async function care(page: Page) {
  for (let guard = 0; guard < 2000; guard++) {
    if (await page.evaluate(() => !!(window as any).__labResult)) return;
    const targets = await page.evaluate(() =>
      [...document.querySelectorAll('[data-pest],[data-boll][data-open="1"]')].map((el) => {
        const r = el.getBoundingClientRect();
        return { kind: el.getAttribute('data-pest') ?? 'boll', x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }),
    );
    // worms first (they bore in if left), then weeds, then fluff
    targets.sort((a, b) => ['worm', 'weed', 'boll'].indexOf(a.kind) - ['worm', 'weed', 'boll'].indexOf(b.kind));
    const t = targets[0];
    if (!t) {
      await page.waitForTimeout(40);
      continue;
    }
    if (t.kind === 'weed') {
      await page.mouse.move(t.x, t.y);
      await page.mouse.down();
      for (let k = 1; k <= 6; k++) await page.mouse.move(t.x, t.y - k * 10);
      await page.mouse.up();
    } else await page.mouse.click(t.x, t.y);
  }
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`cotton · ${mode} · plants, cares and harvests to the end`, async ({ page }) => {
    const params = (defaults as any).difficulty.cotton[mode];
    const spec = specFor(params);
    await page.goto(`/lab/cotton?mode=${mode}&seed=${SEED}&lang=th`);
    await expect(page.locator('button[data-hole]')).toBeVisible();
    await dig(page);
    await sowAt(page, 'hole');
    const level = await water(page, (spec.band[0] + spec.band[1]) / 2);
    expect(level).toBeGreaterThanOrEqual(spec.band[0]);
    expect(level).toBeLessThanOrEqual(spec.band[1]);
    await expect(page.getByRole('button', { name: 'ดูผล ▶' })).toBeVisible();
    await care(page);
    await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 5000 });
    const result = await page.evaluate(() => (window as any).__labResult);
    await expect(page.getByTestId('lab-outcome')).toBeVisible();
    expect(result.finishedLevels).toBe(5);
    expect(result.extra.time_up).toBe(0);
    expect(result.extra.fluff).toBe(6);
    expect(result.extra.wrong).toBe(0);
    expect(result.extra.pests).toBe(spec.weeds + spec.worms + spec.harvestWorms);
    expect(result.step).toBeGreaterThanOrEqual(9);
    console.log(`cotton ${mode}: step ${result.step}, raw ${result.rawScore}, stages ${result.extra.stage_acc.join('/')}, pests ${result.extra.pests_caught}/${result.extra.pests}, timeLeft ${result.extra.timeLeft}s`);
  });
}

test('cotton · medium · sloppy planting and stopping at once → low step', async ({ page }) => {
  await page.goto(`/lab/cotton?mode=medium&seed=${SEED}&lang=th`);
  await expect(page.locator('button[data-hole]')).toBeVisible();
  await dig(page, 6); // 4 hits of 10 taps → 40 %
  await sowAt(page, 'far'); // seed dropped on the grass → 0
  await water(page, 0.999); // gauge full, far over the band → 0
  await page.getByRole('button', { name: 'ดูผล ▶' }).click(); // skip the care phase
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 5000 });
  const result = await page.evaluate(() => (window as any).__labResult);
  expect(result.extra.stage_acc).toEqual([40, 0, 0, 0, 0]);
  expect(result).toMatchObject({ rawScore: 8, finishedLevels: 3, step: 1 });
  expect(result.extra).toMatchObject({ time_up: 0, dig_misses: 6, fluff: 0 });
});

test('cotton · easy · keyboard only (Enter, arrows, hold Space)', async ({ page }) => {
  const spec = specFor((defaults as any).difficulty.cotton.easy);
  await page.goto(`/lab/cotton?mode=easy&seed=${SEED}&lang=th`);
  const holeBtn = page.locator('button[data-hole]');
  await expect(holeBtn).toBeVisible();
  for (let i = 0; i < DIG_TAPS; i++) {
    await holeBtn.focus();
    await page.keyboard.press('Enter');
  }
  // arrows move the seed 12 px a press, Enter drops it
  const seed = page.locator('button[data-seed]');
  await expect(seed).toBeVisible();
  const s = await centre(page, 'button[data-seed]');
  const h = await centre(page, 'span[data-hole]');
  await seed.focus();
  for (let i = 0; i < Math.round((h.x - s.x) / 12); i++) await page.keyboard.press('ArrowRight');
  for (let i = 0; i < Math.round((h.y - s.y) / 12); i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  // hold Space on the watering can
  await page.getByRole('button', { name: 'บัวรดน้ำ' }).focus();
  await page.keyboard.down(' ');
  const mid = (spec.band[0] + spec.band[1]) / 2;
  await page.waitForFunction((v) => Number(document.querySelector('[role="meter"]')?.getAttribute('data-level')) >= v, mid, { polling: 'raf' });
  await page.keyboard.up(' ');
  await page.getByRole('button', { name: 'ระยะต่อไป ▶' }).focus();
  await page.keyboard.press('Enter');
  // care phase: focus each worm / weed / open boll and press Enter
  for (let guard = 0; guard < 2000; guard++) {
    if (await page.evaluate(() => !!(window as any).__labResult)) break;
    const hit = await page.evaluate(() => {
      const el = (document.querySelector('[data-pest="worm"]') ?? document.querySelector('[data-pest="weed"]') ?? document.querySelector('[data-boll][data-open="1"]')) as HTMLElement | null;
      el?.focus();
      return !!el;
    });
    if (hit) await page.keyboard.press('Enter');
    else await page.waitForTimeout(40);
  }
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 5000 });
  const result = await page.evaluate(() => (window as any).__labResult);
  expect(result.finishedLevels).toBe(5);
  expect(result.extra.fluff).toBe(6);
  expect(result.step).toBeGreaterThanOrEqual(9);
});
