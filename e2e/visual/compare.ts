// Pixel comparison helpers: design webp vs Playwright screenshot (pixelmatch, threshold 0.1).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';

export const REPORT_DIR = 'visual-report';
export const DESIGN_DIR = 'handoff/design/screenshots';
export const LIMIT = 0.03;

export interface VisualResult {
  name: string;
  route: string;
  width: number;
  height: number;
  diffPixels: number;
  ratio: number;
  pass: boolean;
  note?: string;
}

/** Decode any image (webp/png) to RGBA of exactly w×h (pads with white if sizes differ). */
async function rgba(input: string | Buffer, w: number, h: number) {
  const img = sharp(input).ensureAlpha();
  const m = await img.metadata();
  if (m.width === w && m.height === h) return img.raw().toBuffer();
  // sharp runs extract before extend inside one pipeline: pad (white) in a first pass, then crop
  const padded = await img.extend({ right: Math.max(0, w - (m.width ?? w)), bottom: Math.max(0, h - (m.height ?? h)), background: '#ffffff' }).png().toBuffer();
  return sharp(padded).ensureAlpha().extract({ left: 0, top: 0, width: w, height: h }).raw().toBuffer();
}

export async function designSize(name: string) {
  const m = await sharp(join(DESIGN_DIR, `${name}.webp`)).metadata();
  return { width: m.width!, height: m.height! };
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Paint the same solid box into both images: parts that cannot be compared (cards from the old design,
 *  SMIL-animated decorations captured at a random time, random game objects). */
function paint(buf: Buffer, w: number, h: number, rects: Rect[]) {
  for (const r of rects) {
    const x0 = Math.max(0, Math.floor(r.x)), y0 = Math.max(0, Math.floor(r.y));
    const x1 = Math.min(w, Math.ceil(r.x + r.width)), y1 = Math.min(h, Math.ceil(r.y + r.height));
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = (y * w + x) * 4;
        buf[i] = 255;
        buf[i + 1] = 0;
        buf[i + 2] = 255;
        buf[i + 3] = 255;
      }
  }
}

export const compareWithDesign = (name: string, route: string, actualPng: Buffer, masks: Rect[] = [], note?: string) =>
  compareImages(name, route, join(DESIGN_DIR, `${name}.webp`), actualPng, masks, note);

/** Compare a screenshot with any reference image (its size decides the compared area). */
export async function compareImages(name: string, route: string, refPath: string, actualPng: Buffer, masks: Rect[] = [], note?: string): Promise<VisualResult> {
  const m = await sharp(refPath).metadata();
  const width = m.width!, height = m.height!;
  const a = await rgba(refPath, width, height);
  const b = await rgba(actualPng, width, height);
  paint(a, width, height, masks);
  paint(b, width, height, masks);
  const diff = new PNG({ width, height });
  const n = pixelmatch(a, b, diff.data, width, height, { threshold: 0.1 });
  const dir = join(REPORT_DIR, 'img');
  mkdirSync(dir, { recursive: true });
  await sharp(a, { raw: { width, height, channels: 4 } }).png().toFile(join(dir, `${name}.design.png`));
  await sharp(b, { raw: { width, height, channels: 4 } }).png().toFile(join(dir, `${name}.actual.png`));
  writeFileSync(join(dir, `${name}.diff.png`), PNG.sync.write(diff));
  const ratio = n / (width * height);
  const res: VisualResult = { name, route, width, height, diffPixels: n, ratio, pass: ratio <= LIMIT, note };
  mkdirSync(join(REPORT_DIR, 'results'), { recursive: true });
  writeFileSync(join(REPORT_DIR, 'results', `${name}.json`), JSON.stringify(res, null, 2));
  return res;
}
