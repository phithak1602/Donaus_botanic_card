// Map picture of the map page (owner, 2026-12-09: "use the real map", style B = drawn in the game's colours).
// Draws the glasshouse area from OpenStreetMap data (tools/data/greenhouse-osm.json, © OpenStreetMap contributors,
// ODbL) inside BOUNDS, north up, Web Mercator, and writes frontend/public/assets/images/map_greenhouse.webp.
// No words on the picture (station names come from the database in the player's language; the © line is shown
// by the page). BOUNDS must stay equal to MAP_BOUNDS in frontend/src/pages/player/MapScreen/mapGeo.ts: the page turns
// GPS positions into points on this picture with them.
//
//   node tools/greenhouse-map.mjs            (from the project root; Playwright's Chromium draws the SVG)
//
// To refresh the OSM data, download the area again (api.openstreetmap.org/api/0.6/map.json?bbox=…) and keep the
// same shape as tools/data/greenhouse-osm.json: { features: [{ kind, line: [[lat, lng], …] } | { kind, pt }] }.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const BOUNDS = { north: 18.888385, south: 18.886315, west: 98.8611, east: 98.86285 };
const W = 1440;
const H = 1800;

const mercY = (lat) => {
  const r = (lat * Math.PI) / 180;
  return Math.log(Math.tan(r) + 1 / Math.cos(r));
};
const px = ([lat, lng]) => [((lng - BOUNDS.west) / (BOUNDS.east - BOUNDS.west)) * W, ((mercY(BOUNDS.north) - mercY(lat)) / (mercY(BOUNDS.north) - mercY(BOUNDS.south))) * H];
const d = (line, close) => 'M' + line.map((p) => px(p).map((v) => v.toFixed(1)).join(',')).join(' L') + (close ? ' Z' : '');
const mPerPx = ((BOUNDS.east - BOUNDS.west) * 111_320 * Math.cos((((BOUNDS.north + BOUNDS.south) / 2) * Math.PI) / 180)) / W;
const m = (metres) => metres / mPerPx; // metres → picture px

const data = JSON.parse(readFileSync(path.join(ROOT, 'tools/data/greenhouse-osm.json'), 'utf8'));
const of = (kind) => data.features.filter((f) => f.kind === kind);

// a few trees on the grass, fixed pseudo-random so the picture does not change between runs
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const trees = [];
for (let i = 0; i < 70; i++) trees.push([rnd() * W, rnd() * H, m(2.2 + rnd() * 2.2)]);

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <pattern id="glass" width="${m(2.4)}" height="${m(2.4)}" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
    <rect width="${m(2.4)}" height="${m(2.4)}" fill="#E9F6F1"/><rect width="${m(0.5)}" height="${m(2.4)}" fill="#CFE9E0"/>
  </pattern>
</defs>
<rect width="${W}" height="${H}" fill="#CFE5BF"/>
${trees.map(([x, y, r]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="#B5D6A3"/>`).join('')}
${of('water').map((f) => `<path d="${d(f.line, true)}" fill="#8CCBE0" stroke="#5AA9C4" stroke-width="${m(0.6)}"/>`).join('')}
${of('road').map((f) => `<path d="${d(f.line, false)}" fill="none" stroke="#C9B98F" stroke-width="${m(6.4)}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}
${of('road').map((f) => `<path d="${d(f.line, false)}" fill="none" stroke="#F7F2E6" stroke-width="${m(5.2)}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}
${of('foot').map((f) => `<path d="${d(f.line, false)}" fill="none" stroke="#FFFDF8" stroke-width="${m(1.5)}" stroke-dasharray="${m(0.4)} ${m(2)}" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}
${of('building').map((f) => `<path d="${d(f.line, true)}" fill="#EFE6D2" stroke="#B8A77E" stroke-width="${m(0.6)}"/>`).join('')}
${of('glasshouse').map((f) => `<path d="${d(f.line, true)}" fill="url(#glass)" stroke="#2F7D4A" stroke-width="${m(1)}" stroke-linejoin="round"/>`).join('')}
${[...of('parking'), ...of('toilets')]
  .map((f) => {
    const [x, y] = px(f.pt);
    if (x < 0 || y < 0 || x > W || y > H) return '';
    const label = f.kind === 'parking' ? 'P' : 'WC';
    const w = label === 'P' ? m(5) : m(7.5);
    return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><rect x="${-w / 2}" y="${-m(2.3)}" width="${w}" height="${m(4.6)}" rx="${m(1.2)}" fill="${f.kind === 'parking' ? '#2B7FAE' : '#FFFDF8'}" stroke="#1B5A33" stroke-width="${m(0.5)}"/><text y="${m(1.3)}" text-anchor="middle" font-family="Arial, sans-serif" font-weight="700" font-size="${m(3.4)}" fill="${f.kind === 'parking' ? '#FFFFFF' : '#1B5A33'}">${label}</text></g>`;
  })
  .join('')}
</svg>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
await page.setContent(`<!DOCTYPE html><html><body style="margin:0">${svg}</body></html>`);
const png = await page.locator('svg').screenshot();
await browser.close();
const out = path.join(ROOT, 'frontend/public/assets/images/map_greenhouse.webp');
const info = await sharp(png).webp({ quality: 82 }).toFile(out);
writeFileSync(path.join(ROOT, 'map-preview/map_greenhouse.svg'), svg);
console.log(`map_greenhouse.webp ${info.width}×${info.height} ${(info.size / 1024).toFixed(0)} KB, ${mPerPx.toFixed(3)} m per px`);
