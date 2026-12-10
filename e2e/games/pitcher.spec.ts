// Game Lab e2e · pitcher (station 1): play each mode to the end the way a player would. Every few frames the test
// reads where the ants and flies are on screen (each insect is a button with data-kind) and taps their centres with
// the mouse; it never taps a bee or a butterfly, and in hard mode it waits while the pitcher lid is closed
// (data-testid="pitcher-lid"). When the clock runs out the host shows GameTimeUp → "ดูผล" → onEnd.
// No lab-only hook is needed: the DOM already tells where the targets are.
import { expect, test } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`pitcher · ${mode} · swats bugs until time is up`, async ({ page }) => {
    const params = (defaults as any).difficulty.pitcher[mode];
    // generous: a dev-server hot reload (other files edited meanwhile) remounts the game and restarts its clock
    test.setTimeout((params.seconds * 3 + 60) * 1000);
    await page.goto(`/lab/pitcher?mode=${mode}&seed=${SEED}&lang=th`);
    const field = page.getByTestId('pitcher-field');
    await expect(field).toBeVisible();
    await expect(page.getByRole('timer')).toBeVisible();

    const seeResults = page.getByRole('button', { name: 'ดูผล', exact: true });
    const deadline = Date.now() + (params.seconds * 3 + 20) * 1000;
    while (Date.now() < deadline) {
      if (await seeResults.isVisible().catch(() => false)) break;
      const targets = await page.evaluate(() => {
        if (document.querySelector('[data-testid="pitcher-lid"]')) return [];
        return [...document.querySelectorAll<HTMLElement>('[data-testid="pitcher-field"] button[data-kind]')]
          .filter((b) => b.dataset.kind === 'ant' || b.dataset.kind === 'fly')
          .map((b) => {
            const r = b.getBoundingClientRect();
            return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
          })
          .filter((p) => p.x > 8 && p.x < 380); // fully entered the field
      });
      for (const p of targets) await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(targets.length ? 30 : 80);
    }
    await expect(page.getByText('หมดเวลา')).toBeVisible();
    await seeResults.click({ force: true }); // the button pulses (never "stable")
    await page.waitForFunction(() => (window as any).__labResult, null, { timeout: 5000 });
    const result = await page.evaluate(() => (window as any).__labResult);
    await expect(page.getByTestId('lab-outcome')).toBeVisible();
    console.log(`pitcher ${mode}: score ${result.rawScore} step ${result.step}`, JSON.stringify(result.extra));
    expect(result.extra.time_up).toBe(1);
    expect(result.durationMs).toBeGreaterThanOrEqual(params.seconds * 1000 - 500);
    expect(result.extra.hits).toBeGreaterThan(10);
    expect(result.extra.bad).toBeLessThanOrEqual(3);
    if (mode !== 'hard') expect(result.extra.blocked).toBe(0);
    expect(result.rawScore).toBeGreaterThan(0);
    // a player who swats nearly every ant and fly lands high on the table (thresholds 200..2000)
    expect(result.step).toBeGreaterThanOrEqual(5);
    expect(result.step).toBeLessThanOrEqual(10);
  });
}
