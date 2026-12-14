// Game Lab e2e · fb_orchidmatch (fallback for station 9): memory pairs in all 3 modes.
// The Lab's ?seed= deals the same cards as logic.ts deal(), so the good run turns every pair at the first try
// (real clicks on the card buttons); the poor run turns only different pictures and stops early.
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { configFor, deal } from '../../frontend/src/games/fb_orchidmatch/logic';

const SEED = 1357;
type Mode = 'easy' | 'medium' | 'hard';

async function labResult(page: Page) {
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 15_000 });
  await expect(page.getByTestId('lab-outcome')).toBeVisible();
  return page.evaluate(() => (window as any).__labResult);
}

const pairsOf = (faces: number[]) => {
  const m = new Map<number, number[]>();
  faces.forEach((f, i) => m.set(f, [...(m.get(f) ?? []), i]));
  return [...m.values()];
};

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`fb_orchidmatch · ${mode} · every pair at the first try → step 10`, async ({ page }) => {
    const cfg = configFor((defaults as any).difficulty.fb_orchidmatch[mode]);
    const faces = deal(cfg, SEED).cards.map((c) => c.face);
    await page.goto(`/lab/fb_orchidmatch?mode=${mode}&seed=${SEED}&lang=th`);
    const cards = page.getByTestId('match-card');
    await expect(cards).toHaveCount(cfg.pairs * 2);
    for (const [k, [a, b]] of pairsOf(faces).entries()) {
      await cards.nth(a).click();
      await cards.nth(b).click();
      await expect(cards.nth(b)).toHaveAttribute('data-state', 'done');
      if (k === 0) await expect(page.getByText(`1/${cfg.pairs}`)).toBeVisible();
    }
    const r = await labResult(page);
    expect(r.rawScore).toBe(cfg.pairs);
    expect(r.extra).toMatchObject({ pairsFound: cfg.pairs, flips: cfg.pairs * 2, time_up: 0, misses: 0 });
    expect(r.step).toBe(10);
  });
}

test('fb_orchidmatch · medium · only different pictures, then ดูผล → low step', async ({ page }) => {
  const cfg = configFor((defaults as any).difficulty.fb_orchidmatch.medium);
  const faces = deal(cfg, SEED).cards.map((c) => c.face);
  await page.goto(`/lab/fb_orchidmatch?mode=medium&seed=${SEED}&lang=th`);
  const cards = page.getByTestId('match-card');
  await expect(cards).toHaveCount(16);
  const b = faces.findIndex((f) => f !== faces[0]);
  for (let n = 0; n < 3; n++) {
    await cards.nth(0).click();
    await cards.nth(b).click();
    await expect(cards.nth(b)).toHaveAttribute('data-state', 'open');
    await expect(cards.nth(b)).toHaveAttribute('data-state', 'down'); // turned back after a moment
  }
  await expect(page.getByText('6 ครั้ง')).toBeVisible();
  await page.getByRole('button', { name: 'ดูผล' }).click();
  const r = await labResult(page);
  expect(r.extra).toMatchObject({ pairsFound: 0, flips: 6, misses: 3, time_up: 0 });
  expect(r.step).toBe(0);
});

test('fb_orchidmatch · keyboard: Tab to a card, arrows move, Enter / Space turn', async ({ page }) => {
  const cfg = configFor((defaults as any).difficulty.fb_orchidmatch.easy);
  const faces = deal(cfg, SEED).cards.map((c) => c.face);
  await page.goto(`/lab/fb_orchidmatch?mode=easy&seed=${SEED}&lang=th`);
  const cards = page.getByTestId('match-card');
  await cards.nth(0).focus();
  await page.keyboard.press('ArrowRight');
  await expect(cards.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(cards.nth(4)).toBeFocused(); // 3 columns
  await page.keyboard.press('Enter');
  await expect(cards.nth(4)).toHaveAttribute('data-state', 'open');
  await expect(cards.nth(4)).toHaveAccessibleName(/การ์ดใบที่ 5 · การ์ดที่เปิดอยู่/);
  const mate = faces.findIndex((f, i) => i !== 4 && f === faces[4]);
  await cards.nth(mate).focus();
  await page.keyboard.press('Space');
  await expect(cards.nth(mate)).toHaveAttribute('data-state', 'done');
  await expect(page.getByText(`1/${cfg.pairs}`)).toBeVisible();
});
