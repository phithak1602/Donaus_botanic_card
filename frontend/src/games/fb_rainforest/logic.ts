// Fallback for station 8 · ค้นหาในป่าฝน: pure rules (no DOM). Flowers, leaves, fruits and bracts are hidden in a
// rainforest picture that can be panned and zoomed; tap one to find it. Hard mode adds decoys: tapping one takes a
// point away (same rule as the AR game it replaces). rawScore = items found − decoys tapped
// (shared/src/rules/steps/fb_rainforest.ts: step = count).
import type { DifficultyParams, RawResult } from '@bcq/shared';
import { num, rng } from '../_shared/rng';

export type FbKind = 'flower' | 'leaf' | 'fruit' | 'bract';
export type DecoyKind = 'weed' | 'rock' | 'cactus';
/** design order of the counters (ดอก ใบ ผล กาบ) */
export const FB_KINDS: FbKind[] = ['flower', 'leaf', 'fruit', 'bract'];
export const DECOY_KINDS: DecoyKind[] = ['weed', 'rock', 'cactus'];
/** decoys when settings say `decoys: true` (a number in settings is used as is) */
export const DEFAULT_DECOYS = 3;

/** zoom of the picture: the design shows it at 1.15 (img transform: scale(1.15)) */
export const BASE_ZOOM = 1.15;
export const MAX_ZOOM = 3;
/** hidden picture size and tap radius in picture px (at zoom 1) */
export const ITEM_PX = 34;
export const HIT_R = 26;
/** spacing of items is measured with this height/width ratio of the picture (≈ the phone frame) */
const ASPECT = 1.45;
const MIN_DIST = 0.18;

export interface FbConfig {
  seconds: number;
  items: number;
  hints: boolean;
  decoys: number;
}

export function configFor(params: DifficultyParams): FbConfig {
  const p = (params ?? {}) as Record<string, unknown>;
  return {
    seconds: num(p.seconds, 90),
    items: Math.max(1, Math.floor(num(p.items, 10))),
    hints: p.hints === true,
    decoys: p.decoys === true ? DEFAULT_DECOYS : Math.max(0, Math.floor(num(p.decoys, 0))),
  };
}

/** items per kind, dealt in design order: 10 → ดอก 3 ใบ 3 ผล 2 กาบ 2 */
export function quotas(items: number): Record<FbKind, number> {
  const q = { flower: 0, leaf: 0, fruit: 0, bract: 0 };
  for (let i = 0; i < items; i++) q[FB_KINDS[i % FB_KINDS.length]]++;
  return q;
}

export interface FbItem {
  id: number;
  kind: FbKind | DecoyKind;
  decoy: boolean;
  /** centre in the picture, 0..1 of its width / height */
  x: number;
  y: number;
  /** degrees, so pictures of the same kind do not look stamped */
  rot: number;
}

export interface Scene {
  items: FbItem[];
}

export function makeScene(cfg: FbConfig, seed: number): Scene {
  const r = rng(seed);
  const kinds: { kind: FbItem['kind']; decoy: boolean }[] = [];
  for (let i = 0; i < cfg.items; i++) kinds.push({ kind: FB_KINDS[i % FB_KINDS.length], decoy: false });
  for (let i = 0; i < cfg.decoys; i++) kinds.push({ kind: DECOY_KINDS[i % DECOY_KINDS.length], decoy: true });
  const items: FbItem[] = [];
  let minD = MIN_DIST;
  for (let id = 0; id < kinds.length; id++) {
    let x = 0.5, y = 0.5;
    for (let tries = 0; ; tries++) {
      x = 0.15 + r() * 0.7;
      y = 0.12 + r() * 0.76;
      if (items.every((o) => Math.hypot(o.x - x, (o.y - y) * ASPECT) >= minD)) break;
      if (tries > 400) {
        minD *= 0.9; // very many items: relax the spacing rather than loop forever
        tries = 0;
      }
    }
    items.push({ id, ...kinds[id], x, y, rot: Math.round(r() * 80 - 40) });
  }
  return { items };
}

// ------------------------------------------------------------------ pan / zoom (screen = t + picture × s)

export interface Frame {
  w: number;
  h: number;
}
export interface Xform {
  s: number;
  tx: number;
  ty: number;
}

export const baseXform = (f: Frame): Xform => ({ s: BASE_ZOOM, tx: (f.w - f.w * BASE_ZOOM) / 2, ty: (f.h - f.h * BASE_ZOOM) / 2 });

/** keeps the picture covering the frame */
export function clampXform(t: Xform, f: Frame): Xform {
  const s = Math.max(BASE_ZOOM, Math.min(MAX_ZOOM, t.s));
  const tx = Math.max(f.w - f.w * s, Math.min(0, t.tx));
  const ty = Math.max(f.h - f.h * s, Math.min(0, t.ty));
  return { s, tx, ty };
}

export const panBy = (t: Xform, dx: number, dy: number, f: Frame) => clampXform({ ...t, tx: t.tx + dx, ty: t.ty + dy }, f);

/** zoom by `factor` keeping the picture point under (px, py) in place */
export function zoomAt(t: Xform, factor: number, px: number, py: number, f: Frame): Xform {
  const s = Math.max(BASE_ZOOM, Math.min(MAX_ZOOM, t.s * factor));
  const cx = (px - t.tx) / t.s;
  const cy = (py - t.ty) / t.s;
  return clampXform({ s, tx: px - cx * s, ty: py - cy * s }, f);
}

/** item centre on screen (px from the frame's inner top-left) */
export const toScreen = (it: Pick<FbItem, 'x' | 'y'>, t: Xform, f: Frame) => ({ x: t.tx + it.x * f.w * t.s, y: t.ty + it.y * f.h * t.s });

/** the item (not yet tapped) under a tap, nearest first; its radius grows with the zoom */
export function hitTest(scene: Scene, st: FbState, px: number, py: number, t: Xform, f: Frame): FbItem | null {
  let best: FbItem | null = null;
  let bestD = Infinity;
  for (const it of scene.items) {
    if (st.found.includes(it.id) || st.decoyHits.includes(it.id)) continue;
    const p = toScreen(it, t, f);
    const d = Math.hypot(p.x - px, p.y - py);
    if (d <= HIT_R * t.s && d < bestD) {
      best = it;
      bestD = d;
    }
  }
  return best;
}

// ------------------------------------------------------------------ state

export interface FbState {
  found: number[];
  decoyHits: number[];
  misses: number;
}
export const emptyState = (): FbState => ({ found: [], decoyHits: [], misses: 0 });

export type TapOutcome = 'found' | 'decoy' | 'miss';

export function tap(st: FbState, it: FbItem | null): { st: FbState; outcome: TapOutcome } {
  if (!it) return { st: { ...st, misses: st.misses + 1 }, outcome: 'miss' };
  if (it.decoy) return { st: { ...st, decoyHits: [...st.decoyHits, it.id] }, outcome: 'decoy' };
  return { st: { ...st, found: [...st.found, it.id] }, outcome: 'found' };
}

export const scoreOf = (st: FbState) => Math.max(0, st.found.length - st.decoyHits.length);
export const isComplete = (st: FbState, cfg: FbConfig) => st.found.length >= cfg.items;

export function counts(scene: Scene, st: FbState): Record<FbKind, { n: number; total: number }> {
  const out = { flower: { n: 0, total: 0 }, leaf: { n: 0, total: 0 }, fruit: { n: 0, total: 0 }, bract: { n: 0, total: 0 } };
  for (const it of scene.items) {
    if (it.decoy) continue;
    const c = out[it.kind as FbKind];
    c.total++;
    if (st.found.includes(it.id)) c.n++;
  }
  return out;
}

/** easy mode hint: the first item not found yet */
export const hintItem = (scene: Scene, st: FbState) => scene.items.find((it) => !it.decoy && !st.found.includes(it.id)) ?? null;

export function resultOf(st: FbState, cfg: FbConfig, durationMs: number, timeUp: boolean, events: RawResult['events']): RawResult {
  return {
    rawScore: scoreOf(st),
    durationMs: Math.round(durationMs),
    events,
    extra: { items: cfg.items, found: st.found.length, decoy_hits: st.decoyHits.length, misses: st.misses, time_up: timeUp ? 1 : 0 },
  };
}

// ------------------------------------------------------------------ design preset (visual test)

/**
 * The design: 6/10 found (ดอก 2/3, ใบ 3/3, ผล 1/2, กาบ 0/2). Two found rings on screen at frame px (70,90) and
 * (230,260) (60 px + 5 px border = 70 px rings), the others found outside the picture, 4 still hidden.
 */
export function designScene(f: Frame): { scene: Scene; st: FbState; last: number } {
  const t = baseXform(f);
  const at = (sx: number, sy: number) => ({ x: (sx - t.tx) / t.s / f.w, y: (sy - t.ty) / t.s / f.h });
  const items: FbItem[] = [
    { id: 0, kind: 'leaf', decoy: false, ...at(105, 125), rot: 0 },
    { id: 1, kind: 'flower', decoy: false, ...at(265, 295), rot: 0 },
    { id: 2, kind: 'leaf', decoy: false, x: -0.3, y: 0.3, rot: 0 },
    { id: 3, kind: 'leaf', decoy: false, x: 1.3, y: 0.4, rot: 0 },
    { id: 4, kind: 'flower', decoy: false, x: -0.3, y: 0.7, rot: 0 },
    { id: 5, kind: 'fruit', decoy: false, x: 1.3, y: 0.8, rot: 0 },
    { id: 6, kind: 'flower', decoy: false, x: 0.22, y: 0.62, rot: -20 },
    { id: 7, kind: 'fruit', decoy: false, x: 0.84, y: 0.14, rot: 15 },
    { id: 8, kind: 'bract', decoy: false, x: 0.72, y: 0.86, rot: 10 },
    { id: 9, kind: 'bract', decoy: false, x: 0.12, y: 0.9, rot: -10 },
  ];
  return { scene: { items }, st: { found: [2, 3, 4, 5, 0, 1], decoyHits: [], misses: 0 }, last: 1 };
}
