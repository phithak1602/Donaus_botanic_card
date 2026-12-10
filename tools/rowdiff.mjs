import sharp from 'sharp';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
const [, , designPath, actualPath, out] = process.argv;
const m = await sharp(designPath).metadata();
const W = m.width, H = m.height;
const a = await sharp(designPath).ensureAlpha().raw().toBuffer();
const b = await sharp(actualPath).ensureAlpha().resize(W, H, { fit: 'contain', position: 'left top', background: '#fff' }).raw().toBuffer();
const d = new PNG({ width: W, height: H });
const n = pixelmatch(a, b, d.data, W, H, { threshold: 0.1 });
const rows = [];
for (let y = 0; y < H; y += 20) {
  let c = 0;
  for (let yy = y; yy < Math.min(H, y + 20); yy++) for (let x = 0; x < W; x++) { const i = (yy * W + x) * 4; if (d.data[i] === 255 && d.data[i + 1] === 0) c++; }
  rows.push(`${y}:${Math.round((c / (W * 20)) * 100)}`);
}
console.log('total', ((n / (W * H)) * 100).toFixed(2) + '%');
console.log(rows.join(' '));
const da = await sharp(a, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
const db = await sharp(b, { raw: { width: W, height: H, channels: 4 } }).png().toBuffer();
await sharp({ create: { width: W * 3 + 20, height: H, channels: 4, background: '#888' } })
  .composite([{ input: da, left: 0, top: 0 }, { input: db, left: W + 10, top: 0 }, { input: PNG.sync.write(d), left: 2 * W + 20, top: 0 }])
  .png().toFile(out);
