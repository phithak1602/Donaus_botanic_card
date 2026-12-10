// Game Lab e2e · fb_camwater (fallback for station 7): keep the golden barrel cactus's water in the band by opening
// the pores at night and closing them by day, in all 3 modes. A small in-page "player" watches the day/night bar
// (data-day on the field) and presses the matching button (a real click) on every animation frame.
// The poor run never touches the buttons. The clock is cut to 24 s through the Lab's difficulty editor (each mode keeps
// its own cycle_s): a full minute per run is long enough for a dev-server reload (files saved elsewhere) to restart it.
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };

const SECONDS = 24;

async function open(page: Page, mode: Mode) {
  await page.goto(`/lab/fb_camwater?mode=${mode}&lang=th`);
  await expect(page.getByTestId('cam-field')).toBeVisible();
  const box = page.locator('textarea');
  await box.fill(JSON.stringify({ ...(defaults as any).difficulty.fb_camwater[mode], seconds: SECONDS }));
  await box.blur();
  await page.getByRole('button', { name: 'เริ่มใหม่' }).click();
  await expect(page.getByTestId('cam-field')).toHaveAttribute('data-water', '62');
}

type Mode = 'easy' | 'medium' | 'hard';

async function labResult(page: Page, timeout = 40_000) {
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout });
  await expect(page.getByTestId('lab-outcome')).toBeVisible();
  return page.evaluate(() => (window as any).__labResult);
}

/** GameHost shows GameTimeUp first; its button hands the result on */
async function passTimeUp(page: Page) {
  const timeUp = page.getByRole('dialog', { name: 'หมดเวลา!' });
  await expect(timeUp).toBeVisible({ timeout: 40_000 });
  await timeUp.getByRole('button', { name: 'ดูผล' }).click({ force: true });
}

function startPlayer() {
  const loop = () => {
    if ((window as any).__labResult) return;
    const f = document.querySelector<HTMLElement>('[data-testid="cam-field"]');
    if (f) {
      const wantOpen = f.dataset.day === '0';
      if ((f.dataset.open === '1') !== wantOpen) document.querySelector<HTMLButtonElement>(`[data-testid="${wantOpen ? 'cam-open' : 'cam-close'}"]`)?.click();
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`fb_camwater · ${mode} · night = open, day = closed for the whole clock → step 10`, async ({ page }) => {
    await open(page, mode);
    await page.evaluate(startPlayer);
    await passTimeUp(page);
    const r = await labResult(page, 5000);
    expect(r.extra.time_up).toBe(1);
    expect(r.extra.toggles).toBeGreaterThanOrEqual(Math.floor((SECONDS * 2) / (defaults as any).difficulty.fb_camwater[mode].cycle_s) - 1);
    expect(r.rawScore).toBeGreaterThanOrEqual(95);
    expect(r.step).toBe(10);
  });
}

test('fb_camwater · medium · never switching the pores → low step', async ({ page }) => {
  await open(page, 'medium');
  await passTimeUp(page);
  const r = await labResult(page, 5000);
  expect(r.extra.toggles).toBe(0);
  expect(r.step).toBeLessThanOrEqual(3);
});

test('fb_camwater · keyboard ← / → / C / Space and Tab + Enter switch the pores; pause stops the water', async ({ page }) => {
  await page.goto(`/lab/fb_camwater?mode=easy&lang=th`);
  const f = page.getByTestId('cam-field');
  await expect(f).toHaveAttribute('data-open', '1');
  await page.keyboard.press('ArrowRight');
  await expect(f).toHaveAttribute('data-open', '0');
  await page.keyboard.press('ArrowLeft');
  await expect(f).toHaveAttribute('data-open', '1');
  await page.keyboard.press('c');
  await expect(f).toHaveAttribute('data-open', '0');
  await page.keyboard.press('Space');
  await expect(f).toHaveAttribute('data-open', '1');
  await page.getByTestId('cam-close').focus();
  await page.keyboard.press('Enter');
  await expect(f).toHaveAttribute('data-open', '0');
  await expect(page.getByTestId('cam-close')).toHaveAttribute('aria-pressed', 'true');
  // closed at night: the water drops… until the pause overlay stops the clock
  await page.getByRole('button', { name: 'หยุดเกม' }).first().click();
  const w = await f.getAttribute('data-water');
  await page.waitForTimeout(800);
  expect(await f.getAttribute('data-water')).toBe(w);
});

test('fb_camwater · ดูผล early: the rest of the clock counts as out of the band', async ({ page }) => {
  await page.goto(`/lab/fb_camwater?mode=easy&lang=th`);
  await expect(page.getByTestId('cam-field')).toBeVisible();
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'ดูผล' }).click();
  const r = await labResult(page, 5000);
  expect(r.extra.time_up).toBe(0);
  expect(r.rawScore).toBeLessThanOrEqual(8);
  expect(r.step).toBeLessThanOrEqual(1);
});
