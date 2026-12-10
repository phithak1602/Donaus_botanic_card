// Dev helper: screenshot a route. node tools/shot.mjs <url-path> <out.png> [width] [height] [fullPage]
import { chromium } from '@playwright/test';
const [, , path, out, w = '390', h = '844', full = '0'] = process.argv;
const base = process.env.BCQ_BASE ?? 'http://localhost:5173';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.goto(base + '/' + path.replace(/^\/+/, ''), { waitUntil: 'networkidle' });
await page.evaluate(() => document.fonts.ready);
await page.waitForTimeout(500);
await page.screenshot({ path: out, fullPage: full === '1' });
if (errors.length) console.log('ERRORS:\n' + errors.join('\n'));
await browser.close();
