// Share images (OG, 1200×630 PNG) drawn as one SVG and rasterised by sharp (librsvg).
// sharp is a native module: it is loaded at runtime (not bundled by esbuild); without it the endpoints answer 503.
// Fonts: librsvg uses the system fonts through fontconfig — "Prompt" when installed, else a generic sans-serif
// (the server needs a font with Thai + CJK glyphs, e.g. Noto Sans Thai / Noto Sans CJK on Linux).
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import type sharpType from 'sharp';
import type { Lang, Tier } from '@bcq/shared';
import { TIER_SYMBOLS } from '@bcq/shared';
import { config } from '../../config';
import { log } from '../../lib/log';

export const OG_W = 1200;
export const OG_H = 630;

type Sharp = typeof sharpType;
let sharpP: Promise<Sharp | null> | null = null;

/** sharp, or null when it is not installed on this machine. */
export function loadSharp(): Promise<Sharp | null> {
  sharpP ??= (async () => {
    try {
      // a variable name keeps esbuild from bundling the native module
      const name = 'sharp';
      const m = (await import(name)) as { default?: Sharp } & Sharp;
      return (m.default ?? m) as Sharp;
    } catch (err) {
      log.warn({ err }, 'sharp is not available: share images are disabled');
      return null;
    }
  })();
  return sharpP;
}

// ── files: web assets (frames, placeholder art, mascots) and staff uploads ────────────────────────────

let webRootCache: string | null | undefined;
/** Folder that holds assets/card/… and locales/… : WEB_DIST_PATH on a server, frontend/public on a dev machine. */
export function webRoot(): string | null {
  if (webRootCache !== undefined) return webRootCache;
  const c = config();
  const cands = [c.WEB_DIST_PATH, '../frontend/dist', '../frontend/public', 'frontend/dist', 'frontend/public'].filter(Boolean).map((p) => resolve(p));
  webRootCache = cands.find((d) => existsSync(resolve(d, 'assets/card/frame_common.webp'))) ?? null;
  return webRootCache;
}

/** Resolve `rel` inside `root` (null when it would leave the folder). */
function inside(root: string, rel: string): string | null {
  const full = resolve(root, rel.replace(/^\/+/, ''));
  const r = relative(root, full);
  if (!r || r.startsWith('..') || isAbsolute(r)) return null;
  return full;
}

/** A card_templates.art_url (or any asset URL of the app) → a file on this machine, or null. */
export function assetFile(url: string | null | undefined): string | null {
  if (!url) return null;
  const c = config();
  const path = url.replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0];
  const up = c.UPLOAD_PUBLIC_URL.replace(/\/+$/, '');
  if (up && path.startsWith(`${up}/`)) {
    const f = inside(resolve(c.UPLOAD_DIR), path.slice(up.length));
    return f && existsSync(f) ? f : null;
  }
  const root = webRoot();
  if (!root || !path.startsWith('/')) return null;
  const f = inside(root, path);
  return f && existsSync(f) ? f : null;
}

/** An image file as a PNG data URI at a size (cover), or null when it cannot be read. */
async function dataUri(file: string | null, w: number, h: number, fit: 'cover' | 'contain' | 'fill' = 'cover'): Promise<string | null> {
  if (!file) return null;
  const sharp = await loadSharp();
  if (!sharp) return null;
  try {
    const buf = await sharp(await readFile(file))
      .resize(w, h, { fit, background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    return `data:image/png;base64,${buf.toString('base64')}`;
  } catch (err) {
    log.warn({ err, file }, 'share image: asset could not be read');
    return null;
  }
}

// ── labels (frontend/locales when found, a few built-in fallbacks) ───────────────────────────────────────

const FALLBACK: Record<string, Record<Lang, string>> = {
  plantcard_seedling: { th: 'ต้นกล้า', en: 'Seedling', zh: '幼苗' },
  plantcard_green_leaf: { th: 'ใบเขียว', en: 'Common', zh: '绿叶' },
  plantcard_bloom: { th: 'ช่อดอก', en: 'Rare', zh: '花簇' },
  plantcard_full_bloom: { th: 'บานสะพรั่ง', en: 'Epic', zh: '盛放' },
  plantcard_botanic_legend: { th: 'ตำนานพฤกษ์', en: 'Legendary', zh: '植物传奇' },
  plantcard_royal_tribute: { th: 'เฉลิมพระเกียรติ', en: 'Royal tribute', zh: '皇家致敬' },
  plantcard_step: { th: 'ขั้น {{n}}/10', en: 'Step {{n}}/10', zh: '第 {{n}}/10 级' },
  runcomplete_run_score: { th: 'คะแนนรอบ', en: 'Run score', zh: '本轮得分' },
  runcomplete_all_10: { th: 'ครบ 10!', en: 'All 10!', zh: '集齐 10 站！' },
  common_easy: { th: 'ง่าย', en: 'Easy', zh: '简单' },
  common_medium: { th: 'กลาง', en: 'Medium', zh: '中等' },
  common_hard: { th: 'ยาก', en: 'Hard', zh: '困难' },
};
const TIER_KEY: Record<Tier, string> = {
  seedling: 'plantcard_seedling',
  common: 'plantcard_green_leaf',
  rare: 'plantcard_bloom',
  epic: 'plantcard_full_bloom',
  legend: 'plantcard_botanic_legend',
  heritage: 'plantcard_royal_tribute',
};

const localeCache = new Map<Lang, Record<string, string>>();
function locale(lang: Lang): Record<string, string> {
  let m = localeCache.get(lang);
  if (m) return m;
  m = {};
  const root = webRoot();
  const f = root ? resolve(root, 'locales', `${lang}.json`) : null;
  if (f && existsSync(f)) {
    try {
      m = JSON.parse(readFileSync(f, 'utf8')) as Record<string, string>;
    } catch {
      m = {};
    }
  }
  localeCache.set(lang, m);
  return m;
}

export function label(lang: Lang, key: string, vars: Record<string, string | number> = {}): string {
  const raw = locale(lang)[key] ?? FALLBACK[key]?.[lang] ?? FALLBACK[key]?.en ?? key;
  return raw.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k: string) => String(vars[k] ?? ''));
}
export const tierLabel = (lang: Lang, tier: Tier) => label(lang, TIER_KEY[tier]);

// ── svg helpers ─────────────────────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);
const FONT = "Prompt, 'Noto Sans Thai', 'Noto Sans SC', Tahoma, sans-serif";

/** Rough rendered width in em: Thai marks take no space, CJK is one em, the rest ~0.58 em. */
function emWidth(s: string): number {
  let w = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c === 0x0e31 || (c >= 0x0e34 && c <= 0x0e3a) || (c >= 0x0e47 && c <= 0x0e4e)) continue;
    w += c >= 0x2e80 ? 1 : c >= 0x0e00 && c <= 0x0e7f ? 0.6 : 0.58;
  }
  return w;
}
/** Font size that fits `s` into `maxW` px (between min and max). */
const fit = (s: string, maxW: number, max: number, min: number) => Math.max(min, Math.min(max, Math.floor(maxW / Math.max(1, emWidth(s)))));

function text(x: number, y: number, s: string, o: { size: number; color: string; weight?: number; anchor?: 'start' | 'end' | 'middle'; italic?: boolean }) {
  return `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${o.size}" font-weight="${o.weight ?? 400}" fill="${o.color}"${
    o.anchor ? ` text-anchor="${o.anchor}"` : ''
  }${o.italic ? ' font-style="italic"' : ''}>${esc(s)}</text>`;
}

const ART_BG: Record<Tier, string> = {
  seedling: '#F1EADB',
  common: '#E4EFE3',
  rare: '#EEF1F4',
  epic: '#FBF1D6',
  legend: '#F3ECFA',
  heritage: '#F1E9FA',
};
export const TIER_COLOR: Record<Tier, string> = {
  seedling: '#C8B48A',
  common: '#4E9A5B',
  rare: '#A9B4BE',
  epic: '#E8C95A',
  legend: '#B48BE0',
  heritage: '#8858B8',
};
const fmt = (n: number) => n.toLocaleString('en-US');

function background(): string {
  const rays = Array.from({ length: 16 }, (_, i) => {
    const a = (i * Math.PI * 2) / 16;
    const b = a + Math.PI / 32;
    const r = 1400;
    const cx = 300;
    const cy = 315;
    return `<path d="M${cx} ${cy} L${cx + r * Math.cos(a)} ${cy + r * Math.sin(a)} L${cx + r * Math.cos(b)} ${cy + r * Math.sin(b)} Z" fill="#FFFFFF" fill-opacity="0.035"/>`;
  }).join('');
  return `<defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#244C37"/><stop offset="1" stop-color="#132A1E"/></linearGradient></defs>
  <rect width="${OG_W}" height="${OG_H}" fill="url(#bg)"/>${rays}`;
}

async function toPng(svg: string): Promise<Buffer> {
  const sharp = await loadSharp();
  if (!sharp) throw new Error('sharp unavailable');
  return sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
}

// ── card image ───────────────────────────────────────────────────────────────────────────────

export interface CardImageData {
  lang: Lang;
  name: string;
  sci: string;
  tier: Tier;
  atk: number | null;
  step: number | null;
  no: string | null;
  art: string | null;
  seasonName: string | null;
  /** shown only when allowed (adult, nickname not under review) */
  owner: string | null;
}

/** 1200×630: the card (template frame + art, 400×560) on the left, its name/tier/ATK on the right. */
export async function renderCardImage(d: CardImageData): Promise<Buffer> {
  const root = webRoot();
  const CW = 400;
  const CH = 560;
  const k = CW / 1200; // template px → card px
  const artW = Math.round(1042 * k);
  const artH = Math.round(749 * k);
  const [frame, art] = await Promise.all([
    dataUri(root ? resolve(root, `assets/card/frame_${d.tier}.webp`) : null, CW, CH, 'fill'),
    dataUri(assetFile(d.art) ?? (root ? resolve(root, 'assets/images/placeholder_card_art.webp') : null), artW, artH),
  ]);
  const cx = 90;
  const cy = 35;
  const ax = cx + Math.round(79 * k);
  const ay = cy + Math.round(297 * k);
  const cardName = fit(d.name, 300, 33, 18);
  const card = [
    `<rect x="${cx + 4}" y="${cy + 10}" width="${CW}" height="${CH}" rx="22" fill="#000" fill-opacity="0.35"/>`,
    `<rect x="${cx}" y="${cy}" width="${CW}" height="${CH}" rx="21" fill="#FFFAF0"/>`,
    `<rect x="${ax}" y="${ay}" width="${artW}" height="${artH}" rx="10" fill="${ART_BG[d.tier]}"/>`,
    art ? `<image x="${ax}" y="${ay}" width="${artW}" height="${artH}" href="${art}"/>` : '',
    frame
      ? `<image x="${cx}" y="${cy}" width="${CW}" height="${CH}" href="${frame}"/>`
      : `<rect x="${cx + 4}" y="${cy + 4}" width="${CW - 8}" height="${CH - 8}" rx="19" fill="none" stroke="${TIER_COLOR[d.tier]}" stroke-width="8"/>`,
    text(cx + Math.round(79 * k), cy + 62, d.name, { size: cardName, color: '#1B3B2B', weight: 700 }),
    text(cx + Math.round(79 * k), cy + 88, d.sci, { size: fit(d.sci, 340, 18, 12), color: '#4A5A50', italic: true }),
    d.step != null ? text(cx + CW - 36, cy + Math.round(1116 * k), label(d.lang, 'plantcard_step', { n: d.step }), { size: 16, color: '#FFE08A', weight: 500, anchor: 'end' }) : '',
    text(cx + Math.round(79 * k), cy + Math.round(1530 * k), TIER_SYMBOLS[d.tier], { size: 20, color: d.tier === 'heritage' ? '#8858B8' : '#C8A020' }),
    text(cx + Math.round(79 * k), cy + Math.round(1585 * k), tierLabel(d.lang, d.tier), { size: 17, color: '#584828', weight: 600 }),
    d.atk != null
      ? text(cx + Math.round(1121 * k), cy + Math.round(1590 * k), fmt(d.atk), { size: 46, color: '#B23A1F', weight: 700, anchor: 'end' })
      : '',
  ].join('');

  const rx = 560;
  const nameSize = fit(d.name, 600, 64, 34);
  const right = [
    text(rx, 92, 'Botanic Card Quest', { size: 28, color: '#E8C95A', weight: 700 }),
    d.seasonName ? text(rx, 130, d.seasonName, { size: 24, color: '#CFE3D5' }) : '',
    text(rx, 230, d.name, { size: nameSize, color: '#FFFFFF', weight: 700 }),
    text(rx, 278, d.sci, { size: fit(d.sci, 600, 30, 20), color: '#CFE3D5', italic: true }),
    `<rect x="${rx}" y="318" width="${Math.round(emWidth(`${TIER_SYMBOLS[d.tier]}  ${tierLabel(d.lang, d.tier)}`) * 34) + 56}" height="54" rx="27" fill="${TIER_COLOR[d.tier]}"/>`,
    text(rx + 24, 355, `${TIER_SYMBOLS[d.tier]}  ${tierLabel(d.lang, d.tier)}`, { size: 30, color: '#132A1E', weight: 700 }),
    d.atk != null ? text(rx, 470, 'ATK', { size: 36, color: '#E8C95A', weight: 700 }) : '',
    d.atk != null ? text(rx + 90, 470, fmt(d.atk), { size: 96, color: '#FFFFFF', weight: 700 }) : '',
    d.step != null ? text(rx, 530, label(d.lang, 'plantcard_step', { n: d.step }), { size: 30, color: '#FFE08A', weight: 600 }) : '',
    d.owner ? text(OG_W - 50, 590, d.owner, { size: fit(d.owner, 400, 28, 18), color: '#CFE3D5', anchor: 'end' }) : '',
    d.no ? text(rx, 590, d.no, { size: 24, color: '#8FB09B' }) : '',
  ].join('');

  return toPng(`<svg xmlns="http://www.w3.org/2000/svg" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">${background()}${card}${right}</svg>`);
}

// ── run image ────────────────────────────────────────────────────────────────────────────────

export interface RunImageData {
  lang: Lang;
  runScore: number;
  stationsPassed: number;
  stationsTotal: number;
  /** one entry per station in order: tier of the best result, null = not passed */
  stationTiers: (Tier | null)[];
  explorerFound: number;
  explorerTotal: number;
  modeLabel: string;
  seasonName: string | null;
  date: string;
  owner: string | null;
}

/** 1200×630: mascot on the left, "All 10!" (when complete), run score and the 10 station badges on the right. */
export async function renderRunImage(d: RunImageData): Promise<Buffer> {
  const root = webRoot();
  const mascot = await dataUri(root ? resolve(root, 'assets/images/mascot_pruk.webp') : null, 380, 460, 'contain');
  const complete = d.stationsPassed >= d.stationsTotal;
  const rx = 470;
  const dots = d.stationTiers
    .map((t, i) => {
      const x = rx + 30 + i * 66;
      const y = 470;
      return t
        ? `<circle cx="${x}" cy="${y}" r="26" fill="${TIER_COLOR[t]}"/>${text(x, y + 9, String(i + 1), { size: 24, color: '#132A1E', weight: 700, anchor: 'middle' })}`
        : `<circle cx="${x}" cy="${y}" r="24" fill="none" stroke="#5E806C" stroke-width="3" stroke-dasharray="6 5"/>${text(x, y + 9, String(i + 1), { size: 22, color: '#5E806C', weight: 600, anchor: 'middle' })}`;
    })
    .join('');
  const body = [
    mascot ? `<image x="50" y="110" width="380" height="460" href="${mascot}"/>` : '',
    text(rx, 92, 'Botanic Card Quest', { size: 28, color: '#E8C95A', weight: 700 }),
    text(rx, 130, [d.seasonName, d.date, d.modeLabel].filter(Boolean).join(d.lang === 'th' ? '  ' : d.lang === 'zh' ? '，' : ', '), { size: 24, color: '#CFE3D5' }),
    complete ? text(rx, 215, label(d.lang, 'runcomplete_all_10'), { size: 64, color: '#E8C95A', weight: 700 }) : '',
    text(rx, complete ? 270 : 230, label(d.lang, 'runcomplete_run_score'), { size: 30, color: '#CFE3D5', weight: 600 }),
    text(rx, complete ? 370 : 340, fmt(d.runScore), { size: 104, color: '#FFFFFF', weight: 700 }),
    dots,
    text(rx, 550, `${d.stationsPassed}/${d.stationsTotal}    E ${d.explorerFound}/${d.explorerTotal}`, { size: 28, color: '#CFE3D5', weight: 600 }),
    d.owner ? text(OG_W - 50, 595, d.owner, { size: fit(d.owner, 400, 28, 18), color: '#CFE3D5', anchor: 'end' }) : '',
  ].join('');
  return toPng(`<svg xmlns="http://www.w3.org/2000/svg" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">${background()}${body}</svg>`);
}
