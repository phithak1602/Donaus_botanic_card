// Game Lab e2e · fb_lotusload (fallback option for station 10): load the giant lily pad in all 3 modes.
// No test hook in the game: a small in-page "player" reads what a player sees — the landing shadow (data-u = where
// the item on the hook would land, or data-water), the items on the pad (data-u, data-kind) and the item on the
// hook — and taps the pond (pointer events, as a finger) when the load would stay close to level. It accepts a
// worse balance the longer it waits. Masses come from logic.ts (ITEMS) like a player who knows rocks are heavy.
// The poor run taps as soon as an item is on the hook.
import { expect, test, type Page } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };
import { ITEMS, TILT_PER_TORQUE, configFor } from '../../frontend/src/games/fb_lotusload/logic';

const SEED = 1;
type Mode = 'easy' | 'medium' | 'hard';
const MASS = Object.fromEntries(Object.entries(ITEMS).map(([k, v]) => [k, v.m]));

async function labResult(page: Page, timeout = 70_000) {
  await page.waitForFunction(() => (window as any).__labResult, null, { timeout });
  await expect(page.getByTestId('lab-outcome')).toBeVisible();
  return page.evaluate(() => (window as any).__labResult);
}

function startPlayer(o: { mass: Record<string, number>; perTorque: number; hasty: boolean }) {
  let readySince = -1;
  let lastTap = 0;
  const tap = (f: HTMLElement) =>
    f.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 5, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1 }));
  const loop = (now: number) => {
    if ((window as any).__labResult) return;
    const f = document.querySelector<HTMLElement>('[data-testid="load-field"]');
    const hook = document.querySelector<HTMLElement>('[data-testid="load-hook"]');
    const sh = document.querySelector<HTMLElement>('[data-testid="load-shadow"]');
    if (f && f.dataset.phase === 'ready' && hook) {
      if (readySince < 0) readySince = now;
      if (o.hasty) {
        if (now - lastTap > 300) {
          lastTap = now;
          tap(f);
        }
      } else if (sh && !sh.dataset.water) {
        const items = [...document.querySelectorAll<HTMLElement>('[data-testid="load-item"]')];
        const t0 = items.reduce((n, el) => n + o.mass[el.dataset.kind!] * Number(el.dataset.u), 0);
        const tn = t0 + o.mass[hook.dataset.kind!] * Number(sh.dataset.u);
        const waited = (now - readySince) / 1000;
        if (Math.abs(tn) * o.perTorque <= 0.5 + waited * 1.5) {
          tap(f);
          readySince = -1;
        }
      }
    } else readySince = -1;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`fb_lotusload · ${mode} · drops where the load stays level → reaches the target`, async ({ page }) => {
    test.setTimeout(90_000);
    const cfg = configFor((defaults as any).difficulty.fb_lotusload[mode]);
    await page.goto(`/lab/fb_lotusload?mode=${mode}&seed=${SEED}&lang=th`);
    await expect(page.getByTestId('load-hook')).toBeVisible();
    await page.evaluate(startPlayer, { mass: MASS, perTorque: TILT_PER_TORQUE, hasty: false });
    const r = await labResult(page);
    expect(r.extra.time_up).toBe(0);
    expect(r.rawScore).toBe(cfg.target);
    expect(r.livesLeft).toBeGreaterThan(0);
    expect(r.step).toBe(10);
  });
}

test('fb_lotusload · medium · letting go at once without looking → lives gone, lower step', async ({ page }) => {
  await page.goto(`/lab/fb_lotusload?mode=medium&seed=${SEED}&lang=th`);
  await expect(page.getByTestId('load-hook')).toBeVisible();
  await page.evaluate(startPlayer, { mass: MASS, perTorque: TILT_PER_TORQUE, hasty: true });
  const r = await labResult(page);
  expect(r.livesLeft).toBe(0);
  expect(r.extra.missed + r.extra.slid).toBeGreaterThanOrEqual(3);
  expect(r.step).toBeLessThan(10);
});

test('fb_lotusload · keyboard Space lets go; pause freezes the trolley', async ({ page }) => {
  await page.goto(`/lab/fb_lotusload?mode=easy&seed=${SEED}&lang=th`);
  const field = page.getByTestId('load-field');
  await expect(page.getByTestId('load-hook')).toBeVisible();
  await expect(page.getByTestId('load-hook')).toHaveAccessibleName('ชิ้นถัดไป กระถาง');
  await page.keyboard.press('Space');
  await expect(field).toHaveAttribute('data-phase', /falling|reload/);
  await expect(page.getByTestId('load-hook')).toBeVisible({ timeout: 3000 });
  await page.getByRole('button', { name: 'หยุดเกม' }).first().click();
  const x0 = (await page.getByTestId('load-hook').boundingBox())!.x;
  await page.waitForTimeout(600);
  expect((await page.getByTestId('load-hook').boundingBox())!.x).toBe(x0);
});
