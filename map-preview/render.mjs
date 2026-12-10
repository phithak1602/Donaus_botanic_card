// Preview only: B-game-style.html → B-game-style.png (run from the project root: node map-preview/render.mjs)
import { chromium } from '@playwright/test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
await page.goto(pathToFileURL(path.join(here, 'B-game-style.html')).href);
await page.locator('svg').screenshot({ path: path.join(here, 'B-game-style.png') });
await browser.close();
