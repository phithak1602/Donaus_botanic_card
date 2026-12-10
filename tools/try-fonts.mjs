// Which font did a design screenshot use? Compares a page (or its [data-visual-root] element) with the design
// under several ?designfont= values. node tools/try-fonts.mjs <Name> <route> [element] [smil]
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import pixelmatch from 'pixelmatch';

const [, , name, route, kind = 'page', smil] = process.argv;
const FONTS = ['', 'fallback', 'Tahoma', 'Leelawadee UI', 'Leelawadee', 'Noto Sans Thai', 'Sarabun', 'Segoe UI', 'Arial', 'sans-serif'];
const base = process.env.BCQ_BASE ?? 'http://localhost:5173';
const design = sharp(`handoff/design/screenshots/${name}.webp`).ensureAlpha();
const m = await design.metadata();
const W = m.width, H = m.height;
const ref = await design.raw().toBuffer();
const browser = await chromium.launch();
const out = [];
for (const f of FONTS) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const sep = route.includes('?') ? '&' : '?';
  const q = `fixture=design&visual=1&lang=th${f ? '&designfont=' + encodeURIComponent(f) : ''}${smil ? '&smil=' + smil : ''}`;
  await page.goto(`${base}/${route.replace(/^\/+/, '')}${sep}${q}`, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const png = kind === 'element' ? await page.locator('[data-visual-root]').screenshot() : await page.screenshot();
  const raw = await sharp(png).ensureAlpha().resize(W, H, { fit: 'contain', position: 'left top', background: '#fff' }).raw().toBuffer();
  const n = pixelmatch(ref, raw, null, W, H, { threshold: 0.1 });
  out.push({ font: f || '(Prompt)', ratio: +((n / (W * H)) * 100).toFixed(2) });
  await page.close();
}
out.sort((a, b) => a.ratio - b.ratio);
console.log(name, JSON.stringify(out));
await browser.close();
