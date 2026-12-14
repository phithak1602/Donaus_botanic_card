// Builds frontend/public/assets/card/ from handoff/card-template/ (owner's card template).
// 1. Erase the text baked into the frames (Thai tier name, rarity symbols, "ATK", "สะสม · ไม่ใช้ดวล") and the dashed
//    placeholders of the habitat icon / status badge, so the app can draw them in 3 languages (DECISIONS.md).
// 2. Make the missing seedling (kraft paper) frame from the common frame by recolouring only the outer border.
// 3. Copy habitat icons, status badges and the shine overlay as webp.
// Run: node tools/card-frames.mjs
import sharp from 'sharp';
import { mkdirSync, readdirSync } from 'node:fs';

const SRC = 'handoff/card-template/';
const OUT = 'frontend/public/assets/card/';
mkdirSync(OUT, { recursive: true });

const FRAMES = { common: '1_common', rare: '2_rare', epic: '3_epic', legend: '4_legendary', heritage: '5_heritage' };
// [x0, y0, x1, y1] inclusive, in 1200×1680 template pixels
const ERASE_ALL = [
  [72, 1480, 500, 1602], // rarity symbols + tier name (bottom left)
  [884, 70, 1127, 281], // dashed habitat circle + status pill (top right)
];
const ERASE_ATK = [996, 1548, 1112, 1600]; // "ATK" label
const ERASE_HERITAGE_RIGHT = [700, 1528, 1127, 1602]; // "สะสม · ไม่ใช้ดวล"

async function load(file) {
  const { data, info } = await sharp(SRC + file + '.png').ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, W: info.width, H: info.height };
}

/** Fill a rectangle from its four edges (Coons patch): keeps smooth gradients of the panel. */
function erase(img, [x0, y0, x1, y1]) {
  const { data, W } = img;
  const at = (x, y) => (y * W + x) * 4;
  const L = (y) => at(x0 - 1, y), R = (y) => at(x1 + 1, y), T = (x) => at(x, y0 - 1), B = (x) => at(x, y1 + 1);
  const src = Buffer.from(data);
  for (let y = y0; y <= y1; y++) {
    const v = (y - y0 + 1) / (y1 - y0 + 2);
    for (let x = x0; x <= x1; x++) {
      const u = (x - x0 + 1) / (x1 - x0 + 2);
      const i = at(x, y);
      for (let k = 0; k < 4; k++) {
        const h = src[L(y) + k] * (1 - u) + src[R(y) + k] * u;
        const vv = src[T(x) + k] * (1 - v) + src[B(x) + k] * v;
        const c = src[at(x0 - 1, y0 - 1) + k] * (1 - u) * (1 - v) + src[at(x1 + 1, y0 - 1) + k] * u * (1 - v) + src[at(x0 - 1, y1 + 1) + k] * (1 - u) * v + src[at(x1 + 1, y1 + 1) + k] * u * v;
        data[i + k] = Math.max(0, Math.min(255, Math.round(h + vv - c)));
      }
    }
  }
}

/** Is (x, y) outside the cream inner panel? Panel is detected per row from the template itself. */
function outerMask(img) {
  const { data, W, H } = img;
  const mask = new Uint8Array(W * H);
  const cream = (i) => data[i] > 240 && data[i + 1] > 235 && data[i + 2] > 220;
  for (let y = 0; y < H; y++) {
    let l = -1, r = -1;
    for (let x = 0; x < W / 2; x++) if (cream((y * W + x) * 4)) { l = x; break; }
    for (let x = W - 1; x > W / 2; x--) if (cream((y * W + x) * 4)) { r = x; break; }
    for (let x = 0; x < W; x++) if (l < 0 || x < l || x > r) mask[y * W + x] = 1;
  }
  return mask;
}

function kraft(img) {
  const { data, W, H } = img;
  const mask = outerMask(img);
  let gMin = 255, gMax = 0;
  for (let p = 0; p < W * H; p++) if (mask[p] && data[p * 4 + 3] > 0) { gMin = Math.min(gMin, data[p * 4 + 1]); gMax = Math.max(gMax, data[p * 4 + 1]); }
  const dark = [138, 111, 66], light = [218, 194, 146];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let p = 0; p < W * H; p++) {
    if (!mask[p]) continue;
    const i = p * 4;
    const t = (data[i + 1] - gMin) / Math.max(1, gMax - gMin);
    const n = (rnd() - 0.5) * 14; // paper fibre speckle
    for (let k = 0; k < 3; k++) data[i + k] = Math.max(0, Math.min(255, Math.round(dark[k] + (light[k] - dark[k]) * t + n)));
  }
}

async function save(img, name) {
  await sharp(img.data, { raw: { width: img.W, height: img.H, channels: 4 } }).webp({ quality: 90, alphaQuality: 100 }).toFile(OUT + name + '.webp');
}

for (const [tier, file] of Object.entries(FRAMES)) {
  const img = await load(file);
  for (const r of ERASE_ALL) erase(img, r);
  erase(img, tier === 'heritage' ? ERASE_HERITAGE_RIGHT : ERASE_ATK);
  await save(img, `frame_${tier}`);
  if (tier === 'common') {
    kraft(img);
    await save(img, 'frame_seedling');
  }
}

for (const f of readdirSync(SRC + 'assets')) {
  if (!f.endsWith('.png')) continue;
  await sharp(SRC + 'assets/' + f).webp({ quality: 92, alphaQuality: 100 }).toFile(OUT + f.replace(/\.png$/, '.webp'));
}
await sharp(SRC + 'shine_overlay.png').webp({ quality: 85, alphaQuality: 100 }).toFile(OUT + 'shine_overlay.webp');
console.log('card assets →', OUT, readdirSync(OUT).length, 'files');
