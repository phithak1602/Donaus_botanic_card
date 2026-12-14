// Game Lab e2e · fallback จับผิดภาพพืช (fb_spotdiff). ?seed= rebuilds the same drawn differences with logic.ts, so
// the test taps each one (on the edited picture, every third on the original), then a poor run stops early.
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { configFor, makeScene } from '../../frontend/src/games/fb_spotdiff/logic';

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';

async function labResult(page: Page) {
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 10_000 });
  await expect(page.getByTestId('lab-outcome')).toBeVisible();
  return page.evaluate(() => (window as any).__labResult);
}

async function frameBox(page: Page, id: string) {
  const el = page.getByTestId(id);
  await expect(el).toBeVisible();
  return el.evaluate((e) => {
    const r = e.getBoundingClientRect();
    return { x: r.left + e.clientLeft, y: r.top + e.clientTop, w: e.clientWidth, h: e.clientHeight };
  });
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`fb_spotdiff · ${mode} · finds every difference`, async ({ page }) => {
    const cfg = configFor((defaults as any).difficulty.fb_spotdiff[mode]);
    const scene = makeScene(cfg, SEED);
    await page.goto(`/lab/fb_spotdiff?mode=${mode}&seed=${SEED}&lang=th`);
    await page.waitForTimeout(300); // frames measured
    const ed = await frameBox(page, 'fbspotdiff-edited');
    const or = await frameBox(page, 'fbspotdiff-original');
    // a tap on nothing (left edge of the edited picture) is only a miss
    await page.mouse.click(ed.x + 3, ed.y + ed.h * 0.25);
    for (const [k, s] of scene.spots.entries()) {
      const b = k % 3 === 2 ? or : ed;
      await page.mouse.click(b.x + s.cx * b.w, b.y + s.cy * b.h);
      if (k < scene.spots.length - 1) await expect(page.getByText(`${k + 1}/${cfg.differences}`, { exact: true })).toBeVisible();
    }
    const r = await labResult(page);
    expect(r.rawScore).toBe(cfg.differences);
    expect(r.extra).toMatchObject({ differences: cfg.differences, found: cfg.differences, time_up: 0 });
    expect(r.extra.misses).toBeGreaterThanOrEqual(1);
    expect(r.step).toBe(10);
  });
}

test('fb_spotdiff · medium · 2 found then ดูผล → step 3', async ({ page }) => {
  const cfg = configFor((defaults as any).difficulty.fb_spotdiff.medium);
  const scene = makeScene(cfg, SEED);
  await page.goto(`/lab/fb_spotdiff?mode=medium&seed=${SEED}&lang=th`);
  await page.waitForTimeout(300);
  const ed = await frameBox(page, 'fbspotdiff-edited');
  for (const s of scene.spots.slice(0, 2)) await page.mouse.click(ed.x + s.cx * ed.w, ed.y + s.cy * ed.h);
  await expect(page.getByText(`2/${cfg.differences}`, { exact: true })).toBeVisible();
  // keyboard: focus the picture, Enter taps at the aim
  await page.getByTestId('fbspotdiff-edited').focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'ดูผล ▶' }).click();
  const r = await labResult(page);
  expect(r.rawScore).toBeGreaterThanOrEqual(2);
  expect(r.extra.found + r.extra.misses).toBe(3);
  expect(r.step).toBe(Math.round((r.rawScore / cfg.differences) * 10));
  expect(r.step).toBeLessThanOrEqual(4);
});
