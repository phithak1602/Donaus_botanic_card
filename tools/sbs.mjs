// Dev helper: side-by-side design | actual | diff from visual-report/img for one page → out png
import sharp from 'sharp';
const [, , name, out, scale = '0.6'] = process.argv;
const d = `visual-report/img/${name}`;
const files = ['design', 'actual', 'diff'].map((k) => `${d}.${k}.png`);
const metas = await Promise.all(files.map((f) => sharp(f).metadata()));
const s = +scale;
const w = Math.round(metas[0].width * s), h = Math.round(metas[0].height * s);
const bufs = await Promise.all(files.map((f) => sharp(f).resize(w, h).png().toBuffer()));
await sharp({ create: { width: w * 3 + 20, height: h, channels: 4, background: '#888' } })
  .composite(bufs.map((b, i) => ({ input: b, left: i * (w + 10), top: 0 })))
  .png()
  .toFile(out);
