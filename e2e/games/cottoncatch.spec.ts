import { expect, test } from '@playwright/test';
import defaults from '../../shared/src/defaults.generated.json' with { type: 'json' };

const SEED = 4242;
type Mode = 'easy' | 'medium' | 'hard';
interface ModeParams {
  seconds: number;
}
const difficulty = defaults.difficulty.cottoncatch as Record<Mode, ModeParams>;

for (const mode of ['easy', 'medium', 'hard'] as Mode[]) {
  test(`cottoncatch · ${mode} · catches puffs until time is up`, async ({ page }) => {
    const params = difficulty[mode];
    test.setTimeout((params.seconds * 3 + 60) * 1000);
    await page.goto(`/lab/cottoncatch?mode=${mode}&seed=${SEED}&lang=th`);
    const field = page.getByTestId('cottoncatch-field');
    await expect(field).toBeVisible();
    await expect(page.getByRole('timer')).toBeVisible();
    const box = (await field.boundingBox())!;
    const y = box.y + box.height - 40;
    await page.mouse.move(box.x + box.width / 2, y);
    await page.mouse.down();

    const seeResults = page.getByRole('button', { name: 'ดูผล', exact: true });
    const deadline = Date.now() + (params.seconds * 3 + 20) * 1000;
    while (Date.now() < deadline) {
      if (await seeResults.isVisible().catch(() => false)) break;
      if (await page.evaluate(() => !!(window as unknown as { __labResult?: unknown }).__labResult)) break;
      const x = await page.evaluate(() => {
        const items = [
          ...document.querySelectorAll<HTMLElement>('[data-testid="cottoncatch-field"] img[data-kind]'),
        ].map((el) => {
          const r = el.getBoundingClientRect();
          return { kind: el.dataset.kind, x: r.x + r.width / 2, y: r.y + r.height / 2 };
        });
        const puffs = items.filter((i) => i.kind === 'puff').sort((a, b) => b.y - a.y);
        const bad = items.filter((i) => i.kind !== 'puff' && i.y > 0);
        const target = puffs.find((p) => !bad.some((b) => b.y > p.y - 20 && Math.abs(b.x - p.x) < 70));
        return target ? target.x : null;
      });
      if (x !== null) await page.mouse.move(x, y, { steps: 3 });
      await page.waitForTimeout(40);
    }
    await page.mouse.up();
    const livesOut = await page.evaluate(() => !!(window as unknown as { __labResult?: unknown }).__labResult);
    if (!livesOut) {
      await expect(page.getByText('หมดเวลา')).toBeVisible();
      await seeResults.click({ force: true });
    }
    await page.waitForFunction(() => (window as unknown as { __labResult?: unknown }).__labResult, null, {
      timeout: 5000,
    });
    const result = await page.evaluate(
      () =>
        (
          window as unknown as {
            __labResult: {
              rawScore: number;
              step: number;
              durationMs: number;
              livesLeft: number;
              extra: Record<string, number>;
            };
          }
        ).__labResult,
    );
    await expect(page.getByTestId('lab-outcome')).toBeVisible();
    console.log(`cottoncatch ${mode}: score ${result.rawScore} step ${result.step}`, JSON.stringify(result.extra));
    if (livesOut) {
      expect(result.livesLeft).toBe(0);
      expect(result.extra.time_up).toBe(0);
    } else {
      expect(result.extra.time_up).toBe(1);
      expect(result.durationMs).toBeGreaterThanOrEqual(params.seconds * 1000 - 500);
    }
    if (mode !== 'hard') expect(livesOut).toBe(false);
    expect(result.extra.caught).toBeGreaterThan(10);
    expect(result.rawScore).toBeGreaterThan(0);
    expect(result.step).toBeGreaterThanOrEqual(3);
  });
}
