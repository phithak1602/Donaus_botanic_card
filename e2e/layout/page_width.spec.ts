import { expect, test } from '@playwright/test';
import { PAGES } from '../visual/pages';

const PAGE_WIDTH = 480;
const SCREENS = [
  { width: 1533, height: 735 },
  { width: 1280, height: 600 },
  { width: 390, height: 664 },
  { width: 375, height: 548 },
];
const EXTRA = [
  { name: 'HowTo', route: '/howto' },
  { name: 'SetPin', route: '/set-pin' },
  { name: 'RunReview', route: '/run/review' },
  { name: 'PaySolo', route: '/start/pay?kind=solo' },
];
const pages = [...PAGES.filter((p) => !/^\/(admin|lab)/.test(p.route)), ...EXTRA];

for (const p of pages) {
  test(`page width ${p.name}`, async ({ page }) => {
    for (const screen of SCREENS) {
      await page.setViewportSize(screen);
      const sep = p.route.includes('?') ? '&' : '?';
      await page.goto(`${p.route}${sep}fixture=design&lang=th`);
      const column = page.locator('.fit-zoom [style*="max-width: 480px"]').first();
      await column.waitFor();
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(700);
      const m = await column.evaluate((el) => {
        const frame = el.closest<HTMLElement>('.fit-frame')!;
        const box = el.getBoundingClientRect();
        const outer = frame.getBoundingClientRect();
        return {
          zoom: frame.dataset.fitZoom,
          width: box.width,
          room: frame.clientWidth,
          left: box.left - outer.left,
          right: outer.left + frame.clientWidth - box.right,
        };
      });
      const at = `${p.name} at ${screen.width}x${screen.height} (zoom ${m.zoom})`;
      expect.soft(Math.abs(m.width - Math.min(PAGE_WIDTH, m.room)), `${at}: ${m.width}px wide`).toBeLessThanOrEqual(1);
      expect.soft(Math.abs(m.left - m.right), `${at}: not centred`).toBeLessThanOrEqual(1);
    }
  });
}
