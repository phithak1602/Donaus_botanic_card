// Dev helper: evaluate an expression on a page. node tools/probe.mjs <path> "<js expression>"
import { chromium } from '@playwright/test';
const [, , path, js] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
p.on('pageerror', (e) => console.log('PAGEERROR', String(e)));
await p.goto('http://localhost:5173/' + path.replace(/^\/+/, ''), { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
await p.waitForTimeout(300);
console.log(await p.evaluate(js));
await b.close();
