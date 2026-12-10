// Pure maths for the ARPhoto sticker (drag / pinch / +- buttons) and for composing the photo on a canvas
// (object-fit: cover / contain → source and destination rectangles). Unit tested in sticker.test.ts.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface StickerPose {
  /** offset (CSS px) from the sticker's design position */
  dx: number;
  dy: number;
  scale: number;
}

export const SCALE_MIN = 0.4;
export const SCALE_MAX = 2.5;
/** +/- buttons and keyboard: one step */
export const SCALE_STEP = 0.15;
export const MOVE_STEP = 16;

export const clampScale = (s: number) => Math.min(SCALE_MAX, Math.max(SCALE_MIN, Number.isFinite(s) ? s : 1));

/** Scale after a pinch: the start scale times how much the finger distance changed. */
export function pinchScale(startScale: number, startDist: number, dist: number): number {
  if (!(startDist > 0) || !(dist > 0)) return clampScale(startScale);
  return clampScale((startScale * dist) / startDist);
}

export const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
export const midpoint = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/**
 * Keeps the sticker's centre inside the stage. `base` = the sticker box at its design position (no offset, scale 1),
 * relative to the stage; scaling is about the box centre, so only the offset moves the centre.
 */
export function clampPose(p: StickerPose, base: Rect, stage: { w: number; h: number }): StickerPose {
  const cx = base.x + base.w / 2;
  const cy = base.y + base.h / 2;
  const dx = Math.min(stage.w - cx, Math.max(-cx, p.dx));
  const dy = Math.min(stage.h - cy, Math.max(-cy, p.dy));
  return { dx, dy, scale: clampScale(p.scale) };
}

/** Part of a source (srcW × srcH) that object-fit: cover shows in a box of boxW × boxH (centred). */
export function coverCrop(srcW: number, srcH: number, boxW: number, boxH: number): Rect {
  if (!(srcW > 0 && srcH > 0 && boxW > 0 && boxH > 0)) return { x: 0, y: 0, w: Math.max(0, srcW), h: Math.max(0, srcH) };
  const k = Math.max(boxW / srcW, boxH / srcH); // CSS px per source px
  const w = boxW / k;
  const h = boxH / k;
  return { x: (srcW - w) / 2, y: (srcH - h) / 2, w, h };
}

/**
 * Source rectangle behind `region` (page coords) of an element `box` (page coords) that shows a srcW × srcH source
 * with object-fit: cover. `mirrored` = the element is flipped horizontally (front camera preview).
 */
export function sourceForRegion(srcW: number, srcH: number, box: Rect, region: Rect, mirrored = false): Rect {
  const crop = coverCrop(srcW, srcH, box.w, box.h);
  const k = box.w > 0 ? crop.w / box.w : 0; // source px per CSS px
  const rx = mirrored ? box.x + box.w - (region.x + region.w) : region.x;
  return { x: crop.x + (rx - box.x) * k, y: crop.y + (region.y - box.y) * k, w: region.w * k, h: region.h * k };
}

/** Where an image of natW × natH lands in a box with object-fit: contain (centred). */
export function containRect(natW: number, natH: number, box: Rect): Rect {
  if (!(natW > 0 && natH > 0)) return { ...box };
  const k = Math.min(box.w / natW, box.h / natH);
  const w = natW * k;
  const h = natH * k;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

/** Output pixels per CSS px for the photo: at least the screen density, about 1080 px wide, at most 4×. */
export const outputScale = (regionW: number, dpr = 1) => Math.min(4, Math.max(dpr || 1, regionW > 0 ? 1080 / regionW : 1));
