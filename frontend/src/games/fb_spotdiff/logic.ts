// Fallback for stations 2 / 9 · จับผิดภาพพืช: pure rules (no DOM). Two copies of a greenhouse picture, the lower one
// edited; tap the spots where they differ (on either picture). Until real picture pairs exist (ASSETS-STATUS §3) the
// edits are drawn by the game over bg_spotdiff: an animal added, a leaf taken away, or a flower in another colour,
// at seeded places from a fixed list of slots, so settings `differences` (6 / 8 / 10) always fit.
// rawScore = differences found (shared/src/rules/steps/fb_spotdiff.ts: step = round(raw ÷ differences × 10)).
import type { DifficultyParams, PlantContent, RawResult } from '@bcq/shared';
import { num, rng, shuffle } from '../_shared/rng';

export interface SpotConfig {
  seconds: number;
  differences: number;
}

export function configFor(params: DifficultyParams): SpotConfig {
  const p = (params ?? {}) as Record<string, unknown>;
  return { seconds: Math.max(1, num(p.seconds, 90)), differences: Math.max(1, Math.floor(num(p.differences, 8))) };
}

/** added = only on the edited picture · missing = only on the original · recolor = on both, other colour on the edited one */
export type DiffKind = 'added' | 'missing' | 'recolor';

/** picture names (frontend/src/assets/manifest.ts IMG keys) each kind draws */
export const KIND_IMAGES: Record<DiffKind, string[]> = {
  added: ['bee', 'bfly_blue', 'bfly_orange', 'ant', 'fly', 'bfly_yellow', 'worm'],
  missing: ['leaf', 'rainleaf', 'leaf'],
  recolor: ['orchid', 'bromeliad', 'orchid'],
};

/** CSS filter of a recoloured flower on the edited picture */
export const RECOLOR_FILTER = 'hue-rotate(150deg) saturate(1.6)';

/**
 * Places for drawn differences (fractions of the picture frame): left / top = picture's top-left corner, w = width.
 * The first three are the design's (bee, blue butterfly, leaf). Slots under the "ต้นฉบับ" pill (top-left of the
 * original picture) only take `added` edits, which are drawn on the edited picture.
 */
export const SLOTS: { left: number; top: number; w: number; addedOnly?: boolean }[] = [
  { left: 0.12, top: 0.14, w: 0.15, addedOnly: true },
  { left: 0.73, top: 0.07, w: 0.16 },
  { left: 0.36, top: 0.62, w: 0.11 },
  { left: 0.05, top: 0.45, w: 0.12 },
  { left: 0.55, top: 0.3, w: 0.12 },
  { left: 0.84, top: 0.45, w: 0.12 },
  { left: 0.2, top: 0.78, w: 0.12 },
  { left: 0.6, top: 0.78, w: 0.12 },
  { left: 0.82, top: 0.8, w: 0.12 },
  { left: 0.4, top: 0.1, w: 0.12 },
  { left: 0.25, top: 0.4, w: 0.11 },
  { left: 0.68, top: 0.55, w: 0.11 },
];
/** width ÷ height of the picture frame on a 390 × 844 phone (366 × 306 px): pictures are about square */
export const FRAME_ASPECT = 1.2;

export interface Spot {
  id: number;
  kind: DiffKind;
  /** manifest image name of a drawn edit (none for staff picture pairs) */
  img: string | null;
  left: number;
  top: number;
  w: number;
  rot: number;
  /** centre of the found ring / tap target, fractions of the frame */
  cx: number;
  cy: number;
}

export interface Scene {
  spots: Spot[];
  /** staff picture pair (gameAssets) instead of bg_spotdiff + drawn edits */
  original: string | null;
  edited: string | null;
}

const centre = (left: number, top: number, w: number) => ({ cx: left + w / 2, cy: top + (w * FRAME_ASPECT) / 2 });

/** `differences` drawn edits on seeded slots (at most SLOTS.length). */
export function makeScene(cfg: SpotConfig, seed: number): Scene {
  const r = rng(seed);
  const n = Math.min(cfg.differences, SLOTS.length);
  const slots = shuffle(r, SLOTS.map((_, i) => i)).slice(0, n).sort((a, b) => a - b);
  const used: Record<DiffKind, number> = { added: 0, missing: 0, recolor: 0 };
  const pool: DiffKind[] = ['added', 'added', 'missing', 'recolor'];
  const spots = slots.map((si, id): Spot => {
    const s = SLOTS[si];
    const kind: DiffKind = s.addedOnly ? 'added' : pool[Math.floor(r() * pool.length)];
    const imgs = KIND_IMAGES[kind];
    const img = imgs[used[kind]++ % imgs.length];
    return { id, kind, img, left: s.left, top: s.top, w: s.w, rot: Math.round((r() - 0.5) * 50), ...centre(s.left, s.top, s.w) };
  });
  return { spots, original: null, edited: null };
}

/**
 * Staff picture pair: card_templates.game_assets slots `spotdiff_original` + `spotdiff_edited` (image URLs) +
 * `spotdiff_spots` (JSON [{x, y}] = centres of the differences, fractions of the picture). The frame shows the
 * pictures with object-fit: cover, so the spots are mapped once the picture size is known (see coverPoint).
 * Up to `differences` spots are used. Missing / broken slots → null (drawn edits are used).
 */
export function staffPair(plant: Pick<PlantContent, 'gameAssets'> | null | undefined, cfg: SpotConfig): { original: string; edited: string; points: { x: number; y: number }[] } | null {
  const a = plant?.gameAssets;
  if (!a?.spotdiff_original || !a.spotdiff_edited || !a.spotdiff_spots) return null;
  let list: unknown;
  try {
    list = JSON.parse(a.spotdiff_spots);
  } catch {
    return null;
  }
  if (!Array.isArray(list)) return null;
  const points = list
    .filter((p): p is { x: number; y: number } => !!p && typeof p.x === 'number' && typeof p.y === 'number' && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)
    .slice(0, cfg.differences);
  return points.length ? { original: a.spotdiff_original, edited: a.spotdiff_edited, points } : null;
}

/** A point of a picture (fractions) → fractions of a frame that shows the picture with object-fit: cover. */
export function coverPoint(pt: { x: number; y: number }, img: { w: number; h: number }, frame: { w: number; h: number }) {
  const s = Math.max(frame.w / img.w, frame.h / img.h);
  const ox = (frame.w - img.w * s) / 2;
  const oy = (frame.h - img.h * s) / 2;
  return { x: (pt.x * img.w * s + ox) / frame.w, y: (pt.y * img.h * s + oy) / frame.h };
}

export function staffScene(pair: NonNullable<ReturnType<typeof staffPair>>, img: { w: number; h: number }, frame: { w: number; h: number }): Scene {
  const spots = pair.points.map((p, id): Spot => {
    const c = coverPoint(p, img, frame);
    return { id, kind: 'added', img: null, left: c.x, top: c.y, w: 0, rot: 0, cx: c.x, cy: c.y };
  });
  return { spots, original: pair.original, edited: pair.edited };
}

/** tap radius in px (a finger is ~40 px wide) */
export const HIT_PX = 34;

/** The spot not found yet nearest a tap (frame px), within HIT_PX of its centre (or inside a big drawn edit). */
export function hitTest(scene: Scene, found: number[], x: number, y: number, frame: { w: number; h: number }): Spot | null {
  let best: Spot | null = null;
  let bestD = Infinity;
  for (const s of scene.spots) {
    if (found.includes(s.id)) continue;
    const d = Math.hypot(s.cx * frame.w - x, s.cy * frame.h - y);
    const r = Math.max(HIT_PX, (s.w * frame.w) / 2 + 6);
    if (d <= r && d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best;
}

export interface SpotState {
  found: number[];
  misses: number;
}

export const emptyState = (): SpotState => ({ found: [], misses: 0 });

export function tap(st: SpotState, spot: Spot | null): { st: SpotState; outcome: 'found' | 'miss' } {
  if (!spot || st.found.includes(spot.id)) return { st: { ...st, misses: st.misses + 1 }, outcome: 'miss' };
  return { st: { ...st, found: [...st.found, spot.id] }, outcome: 'found' };
}

export const isComplete = (st: SpotState, scene: Scene) => scene.spots.length > 0 && st.found.length >= scene.spots.length;

export function resultOf(st: SpotState, scene: Scene, durationMs: number, timeUp: boolean, events: RawResult['events']): RawResult {
  return {
    rawScore: st.found.length,
    durationMs: Math.round(durationMs),
    events,
    extra: { differences: scene.spots.length, found: st.found.length, misses: st.misses, time_up: timeUp ? 1 : 0 },
  };
}

// ------------------------------------------------------------------ design preset (visual test)

/**
 * The design: 2 of 5 found, 0:44. On the edited picture: a bee (found, ring at 19 % / 28 %), a blue butterfly
 * (found, 70 × 50 ring at 81 % / 22 %) and a leaf (not found yet; the tap ripple pings at 42 % / 72 %). The other two
 * differences are not drawn in the design, so they wait outside the picture.
 */
export function designScene(): { scene: Scene; st: SpotState; rings: { id: number; cx: number; cy: number; w: number; h: number }[]; ping: { x: number; y: number } } {
  const spots: Spot[] = [
    { id: 0, kind: 'added', img: 'bee', left: 0.12, top: 0.14, w: 0.15, rot: 0, cx: 0.19, cy: 0.28 },
    { id: 1, kind: 'added', img: 'bfly_blue', left: 0.73, top: 0.07, w: 0.16, rot: 0, cx: 0.81, cy: 0.22 },
    { id: 2, kind: 'added', img: 'leaf', left: 0.36, top: 0.62, w: 0.11, rot: 30, cx: 0.42, cy: 0.72 },
    { id: 3, kind: 'added', img: null, left: -1, top: -1, w: 0, rot: 0, cx: -1, cy: -1 },
    { id: 4, kind: 'added', img: null, left: -1, top: -1, w: 0, rot: 0, cx: -1, cy: -1 },
  ];
  return {
    scene: { spots, original: null, edited: null },
    st: { found: [0, 1], misses: 0 },
    rings: [
      { id: 0, cx: 0.19, cy: 0.28, w: 64, h: 64 },
      { id: 1, cx: 0.81, cy: 0.22, w: 70, h: 50 },
    ],
    ping: { x: 0.42, y: 0.72 },
  };
}
