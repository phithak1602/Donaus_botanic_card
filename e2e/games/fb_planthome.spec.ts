// Game Lab e2e · fallback พาพืชกลับบ้าน (fb_planthome). The Lab plant (station 4) has no staff items, so the deck is
// the design sample (ถังทอง → ทะเลทราย); ?seed= keeps the deal reproducible. The test drags each card with the mouse
// onto its habitat (some by tapping the tile or with the keyboard), then a poor run drops most cards wrong.
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { DEFAULT_DECK, current, drop, emptyState, setup } from '../../frontend/src/games/fb_planthome/logic';

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';

async function labResult(page: Page) {
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 10_000 });
  await expect(page.getByTestId('lab-outcome')).toBeVisible();
  return page.evaluate(() => (window as any).__labResult);
}

async function dragTo(page: Page, home: string) {
  const card = await page.getByTestId('fbplanthome-card').boundingBox();
  const tile = await page.getByTestId(`fbplanthome-home-${home}`).boundingBox();
  await page.mouse.move(card!.x + card!.width / 2, card!.y + card!.height / 2);
  await page.mouse.down();
  const tx = tile!.x + tile!.width / 2, ty = tile!.y + tile!.height / 2;
  await page.mouse.move((card!.x + tx) / 2, (card!.y + ty) / 2, { steps: 4 });
  await page.mouse.move(tx, ty, { steps: 4 });
  await page.mouse.up();
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`fb_planthome · ${mode} · every plant to its home`, async ({ page }) => {
    const s = setup((defaults as any).difficulty.fb_planthome[mode], DEFAULT_DECK, SEED);
    await page.goto(`/lab/fb_planthome?mode=${mode}&seed=${SEED}&lang=th`);
    await expect(page.getByTestId(/^fbplanthome-home-/)).toHaveCount(s.habitats.length);
    let st = emptyState();
    for (let i = 0; i < s.deal.length; i++) {
      const c = current(st, s)!;
      await expect(page.getByTestId('fbplanthome-card')).toHaveAttribute('aria-label', 'ถังทอง');
      if (i === 1) await page.getByTestId(`fbplanthome-home-${c.habitat}`).click();
      else if (i === 2) await page.keyboard.press(String(s.habitats.indexOf(c.habitat) + 1));
      else await dragTo(page, c.habitat);
      st = drop(st, s, c.habitat).st;
      await expect(page.getByText(`${st.correct}/${s.deal.length}`, { exact: true })).toBeVisible();
    }
    const r = await labResult(page);
    expect(r.rawScore).toBe(s.deal.length);
    expect(r.extra).toMatchObject({ plants: s.deal.length, correct: s.deal.length, wrong: 0, time_up: 0 });
    expect(r.step).toBe(10);
  });
}

test('fb_planthome · medium · most plants to the wrong home → low step', async ({ page }) => {
  const s = setup((defaults as any).difficulty.fb_planthome.medium, DEFAULT_DECK, SEED);
  await page.goto(`/lab/fb_planthome?mode=medium&seed=${SEED}&lang=th`);
  for (let i = 0; i < s.deal.length; i++) {
    const c = s.deal[i];
    const home = i < 2 ? c.habitat : s.habitats.find((h) => h !== c.habitat)!;
    await expect(page.getByText(`${Math.min(i, 2)}/${s.deal.length}`, { exact: true })).toBeVisible();
    await dragTo(page, home);
  }
  const r = await labResult(page);
  expect(r.rawScore).toBe(2);
  expect(r.extra).toMatchObject({ correct: 2, wrong: s.deal.length - 2, time_up: 0 });
  expect(r.step).toBe(2);
});
