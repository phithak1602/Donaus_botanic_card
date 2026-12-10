// Compares every finished page with its design screenshot (PROMPTS คำสั่ง 1 "ระบบตรวจความเหมือนดีไซน์").
// Run: npm run visual   or   npm run visual -- ErrQR
import { test, expect } from '@playwright/test';
import { PAGES } from './pages';
import { compareWithDesign, designSize, LIMIT } from './compare';

const only = process.env.VISUAL_ONLY?.split(',').filter(Boolean);

for (const p of PAGES.filter((x) => !only?.length || only.includes(x.name))) {
  test(`visual ${p.name}`, async ({ page }) => {
    const size = await designSize(p.name);
    const kind = p.kind ?? (size.width >= 1000 ? 'admin' : 'mobile');
    const viewport = p.viewport ?? (kind === 'admin' ? { width: 1440, height: 1000 } : kind === 'element' ? { width: 390, height: 844 } : { width: size.width, height: Math.min(size.height, 844) });
    await page.setViewportSize(viewport);
    const sep = p.route.includes('?') ? '&' : '?';
    const font = (p.designFont === 'fallback' ? '&designfont=fallback' : '') + (p.smil != null ? `&smil=${p.smil}` : '') + (p.anim === 'off' ? '&anim=off' : '');
    await page.goto(`${p.route}${sep}fixture=design&visual=1&lang=th${font}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400 + (p.wait ?? 0));
    let shot: Buffer;
    let origin = { x: 0, y: 0 };
    if (kind === 'element') {
      const root = page.locator('[data-visual-root]').first();
      origin = (await root.boundingBox()) ?? origin;
      shot = await root.screenshot();
    } else shot = await page.screenshot({ fullPage: size.height > viewport.height });
    // PlantCard (template differs from the old design card) and [data-visual-mask] are painted out in both images
    const masks = await page.evaluate(
      ([ox, oy]) =>
        [...document.querySelectorAll('[data-testid="plant-card"],[data-visual-mask]')].map((el) => {
          const r = el.getBoundingClientRect();
          return { x: r.x + scrollX - ox, y: r.y + scrollY - oy, width: r.width, height: r.height };
        }),
      [origin.x, origin.y],
    );
    const r = await compareWithDesign(p.name, p.route, shot, [...masks, ...(p.masks ?? [])], p.note);
    test.info().annotations.push({ type: 'diff', description: `${(r.ratio * 100).toFixed(2)}%` });
    expect(r.ratio, `${p.name}: ${(r.ratio * 100).toFixed(2)}% pixels differ (limit ${LIMIT * 100}%)`).toBeLessThanOrEqual(LIMIT);
  });
}
