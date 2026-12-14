// Placeholder PWA icons (no app icon in handoff/assets yet → DECISIONS.md): mascot on the theme green,
// inside the maskable safe zone (80 %). node tools/pwa-icons.mjs
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
const src = 'frontend/public/assets/images/mascot_pruk.webp';
mkdirSync('frontend/public/icons', { recursive: true });
for (const size of [192, 512]) {
  const inner = Math.round(size * 0.66);
  const art = await sharp(src).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const name = `icon-${size}.png`;
  await sharp({ create: { width: size, height: size, channels: 4, background: '#1B3B2B' } })
    .composite([{ input: art, gravity: 'center' }])
    .png()
    .toFile(`frontend/public/icons/${name}`);
  console.log('wrote', name);
}
