// Finds the SVG animation time at which a design screenshot was taken (the design tool froze CSS animations
// only, SMIL kept running). Prints the best ?smil= value for e2e/visual/pages.ts.
// node tools/find-smil.mjs <Name> <route> [maxSeconds=30] [step=0.1] [fallback]
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import pixelmatch from 'pixelmatch';

const [, , name, route, max = '30', step = '0.1', font] = process.argv;
const base = process.env.BCQ_BASE ?? 'http://localhost:5173';
const design = sharp(`handoff/design/screenshots/${name}.webp`).ensureAlpha();
const m = await design.metadata();
const W = m.width, H = m.height;
const ref = await design.raw().toBuffer();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: Math.min(H, 844) }, deviceScaleFactor: 1 });
const sep = route.includes('?') ? '&' : '?';
await page.goto(`${base}/${route.replace(/^\/+/, '')}${sep}fixture=design&visual=1&lang=th${font ? '&designfont=fallback' : ''}`, { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(400);
let best = { t: 0, n: Infinity };
const coarse = [];
for (let t = 0; t < +max; t += +step) coarse.push(t);
const tryAll = async (times) => {
for (const t of times) {
  await page.evaluate((tt) => document.querySelectorAll('svg').forEach((s) => !s.ownerSVGElement && s.setCurrentTime(tt)), t);
  const png = await page.screenshot({ fullPage: H > 844 });
  const raw = await sharp(png).ensureAlpha().resize(W, H, { fit: 'contain', position: 'left top', background: '#fff' }).raw().toBuffer();
  const n = pixelmatch(ref, raw, null, W, H, { threshold: 0.1 });
  if (n < best.n) best = { t: +t.toFixed(3), n };
}
};
await tryAll(coarse);
// refine around the best coarse time
const c = best.t;
await tryAll(Array.from({ length: 41 }, (_, i) => Math.max(0, c - +step + (i * +step) / 20)));
console.log(JSON.stringify({ name, smil: best.t, ratio: +(best.n / (W * H) * 100).toFixed(2) }));
await browser.close();
