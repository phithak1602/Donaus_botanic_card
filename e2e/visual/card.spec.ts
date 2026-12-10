// PlantCard: every tier, front + back, 3 languages, rendered at template size (1200 px) from /lab/card?solo=1.
// The owner's template has no ref-*.png yet, so this keeps Playwright baselines (e2e/visual/card.spec.ts-snapshots)
// and also compares the empty frame against handoff/card-template/<n>_<tier>.png when ref images are added.
import { test, expect } from '@playwright/test';
import { existsSync } from 'node:fs';
import { compareImages } from './compare';

const TIERS = ['seedling', 'common', 'rare', 'epic', 'legend', 'heritage'] as const;
const LANGS = ['th', 'en', 'zh'] as const;

for (const tier of TIERS)
  for (const side of ['front', 'back'] as const)
    for (const lang of LANGS) {
      test(`card ${tier} ${side} ${lang}`, async ({ page }) => {
        await page.setViewportSize({ width: 1200, height: 1680 });
        await page.goto(`/lab/card?solo=1&tier=${tier}&side=${side}&lang=${lang}&w=1200&visual=1`, { waitUntil: 'networkidle' });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(300);
        const card = page.locator('[data-testid="plant-card"]');
        const shot = await card.screenshot({ omitBackground: true });
        const ref = `handoff/card-template/ref-${tier}-${side}-${lang}.png`;
        if (existsSync(ref)) {
          const { ratio } = await compareImages(`card-${tier}-${side}-${lang}`, `/lab/card ${tier}`, ref, shot);
          expect(ratio).toBeLessThanOrEqual(0.03);
        } else {
          expect(shot).toMatchSnapshot(`card-${tier}-${side}-${lang}.png`, { maxDiffPixelRatio: 0.03 });
        }
      });
    }
