import { chromium } from '@playwright/test';
const [, , path, sel] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
await p.goto('http://localhost:5173/' + path, { waitUntil: 'networkidle' });
await p.evaluate(() => document.fonts.ready);
console.log(await p.evaluate((s) => [...document.querySelectorAll(s)].map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName} y=${r.y.toFixed(1)} h=${r.height.toFixed(1)} w=${r.width.toFixed(1)}`; }).join('\n'), sel));
console.log('doc', await p.evaluate(() => document.documentElement.scrollHeight));
await b.close();
