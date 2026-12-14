// Game Lab e2e · fb_frog (fallback for station 10): jump across the bobbing lily pads in all 3 modes.
// No test hook in the game: a small "player" runs inside the page on every animation frame, looks at the next pad
// and the landing ring (data-testid) and taps the pond (pointer events, as a finger) when the pad covers the ring.
// The poor run taps without looking, so the frog keeps splashing until its lives run out.
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { CATCH, configFor } from '../../frontend/src/games/fb_frog/logic';

const SEED = 2468;
type Mode = 'easy' | 'medium' | 'hard';

async function labResult(page: Page, timeout = 70_000) {
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout });
  await expect(page.getByTestId('lab-outcome')).toBeVisible();
  return page.evaluate(() => (window as any).__labResult);
}

/** in-page player: taps when the next pad's centre is well inside the catch distance of the ring */
function startPlayer(opts: { catchShare: number; blind: boolean }) {
  let lastTap = 0;
  const loop = (now: number) => {
    if ((window as any).__labResult) return;
    const field = document.querySelector<HTMLElement>('[data-testid="frog-field"]');
    const pad = document.querySelector<HTMLElement>('[data-testid="frog-pad-next"]');
    const ring = document.querySelector<HTMLElement>('[data-testid="frog-ring"]');
    if (field && field.dataset.phase === 'stand') {
      let go = false;
      if (opts.blind) go = now - lastTap > 700;
      else if (pad && ring) {
        const p = pad.getBoundingClientRect();
        const r = ring.getBoundingClientRect();
        const dy = Math.abs(p.top + p.height / 2 - (r.top + r.height / 2));
        go = dy <= p.width * opts.catchShare * 0.6 && now - lastTap > 150;
      }
      if (go) {
        lastTap = now;
        field.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 3, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 }));
      }
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`fb_frog · ${mode} · jumps when the pad covers the ring → reaches the target`, async ({ page }) => {
    test.setTimeout(90_000);
    const cfg = configFor((defaults as any).difficulty.fb_frog[mode]);
    await page.goto(`/lab/fb_frog?mode=${mode}&seed=${SEED}&lang=th`);
    await expect(page.getByTestId('frog-field')).toBeVisible();
    await expect(page.getByTestId('frog-ring')).toBeVisible();
    await page.evaluate(startPlayer, { catchShare: CATCH, blind: false });
    const r = await labResult(page);
    expect(r.rawScore).toBe(cfg.target);
    expect(r.extra.crossed).toBe(cfg.target);
    expect(r.extra.time_up).toBe(0);
    expect(r.livesLeft).toBeGreaterThan(0);
    expect(r.step).toBe(10);
  });
}

test('fb_frog · medium · tapping without looking splashes → low step', async ({ page }) => {
  await page.goto(`/lab/fb_frog?mode=medium&seed=${SEED}&lang=th`);
  await expect(page.getByTestId('frog-field')).toBeVisible();
  await page.evaluate(startPlayer, { catchShare: CATCH, blind: true });
  const r = await labResult(page);
  expect(r.livesLeft).toBe(0);
  expect(r.extra.splashes).toBe(3);
  expect(r.step).toBeLessThanOrEqual(4);
});

test('fb_frog · keyboard Space jumps; pause freezes the pond', async ({ page }) => {
  await page.goto(`/lab/fb_frog?mode=easy&seed=${SEED}&lang=th`);
  const field = page.getByTestId('frog-field');
  await expect(page.getByTestId('frog-ring')).toBeVisible();
  await page.keyboard.press('Space');
  await expect(field).toHaveAttribute('data-phase', /jump|splash/);
  await expect(field).toHaveAttribute('data-phase', 'stand', { timeout: 3000 });
  await page.getByRole('button', { name: 'หยุดเกม' }).first().click();
  const pad = page.getByTestId('frog-pad-next');
  const y0 = (await pad.boundingBox())!.y;
  await page.waitForTimeout(600);
  expect((await pad.boundingBox())!.y).toBe(y0);
});

test('fb_frog · the clock runs out → time_up 1', async ({ page }) => {
  await page.goto(`/lab/fb_frog?mode=easy&seed=${SEED}&lang=th`);
  await expect(page.getByTestId('frog-field')).toBeVisible();
  const box = page.locator('textarea');
  await box.fill(JSON.stringify({ ...(defaults as any).difficulty.fb_frog.easy, seconds: 3 }));
  await box.blur();
  await page.getByRole('button', { name: 'เริ่มใหม่' }).click();
  const timeUp = page.getByRole('dialog', { name: 'หมดเวลา!' });
  await expect(timeUp).toBeVisible({ timeout: 15_000 });
  await timeUp.getByRole('button', { name: 'ดูผล' }).click({ force: true });
  const r = await labResult(page, 5000);
  expect(r.extra.time_up).toBe(1);
  expect(r.rawScore).toBe(0);
});
