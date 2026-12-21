import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';

const DIR = resolve(__dirname, '../../public/assets/images');
const files = readdirSync(DIR).filter((f) => /^mascot_.+\.webp$/.test(f));

async function opaqueEdgePixels(file: string): Promise<number> {
  const { data, info } = await sharp(resolve(DIR, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height, channels } = info;
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const onEdge = x === 0 || y === 0 || x === width - 1 || y === height - 1;
      if (onEdge && data[(y * width + x) * channels + 3] > 20) count += 1;
    }
  }
  return count;
}

describe('mascot art', () => {
  it('has all five characters', () => {
    expect(files).toHaveLength(5);
  });

  it.each(files)('%s is a whole figure, not cut at the edge of the image', async (file) => {
    expect(await opaqueEdgePixels(file)).toBe(0);
  });
});
