// Station 8 · AR ป่าฝน: pure rules (no DOM). Pieces (flower / leaf / fruit of 4 rainforest plants) hang around the
// player in yaw/pitch space; the phone's orientation is the view. Tap a piece = collect it. Hard mode adds decoys:
// tapping one takes a point away (docs/05 "มีของหลอกหักแต้ม"). rawScore = pieces collected − decoys tapped
// (shared/src/rules/steps/rainforest_ar.ts: step = count).
import type { DifficultyParams, RawResult } from '@bcq/shared';
import { num, rng, shuffle } from '../_shared/rng';
import { angleDiff, wrap360, type View } from '../_shared/gyro';

export type PieceType = 'joey_leaf' | 'banana_flower' | 'kerri_fruit' | 'golden_leaf';
export type DecoyType = 'cactus' | 'weed' | 'rock';
export type Category = 'leaf' | 'flower' | 'fruit';

/** order = design order; pieces are dealt round-robin so 10 pieces = 3/3/2/2 */
export const PIECE_TYPES: PieceType[] = ['joey_leaf', 'banana_flower', 'kerri_fruit', 'golden_leaf'];
export const DECOY_TYPES: DecoyType[] = ['cactus', 'weed', 'rock'];
export const CATEGORY: Record<PieceType, Category> = { joey_leaf: 'leaf', banana_flower: 'flower', kerri_fruit: 'fruit', golden_leaf: 'leaf' };
export const CATEGORIES: Category[] = ['leaf', 'flower', 'fruit'];

/** piece diameter on screen (px) per settings.difficulty.rainforest_ar.<mode>.piece_size (design = 84 px) */
export const PIECE_PX: Record<string, number> = { large: 104, normal: 84, small: 64 };
/** seconds a piece stays at one spot before it floats to another spot of its sector ("ลอยนาน" = long) */
export const FLOAT_S: Record<string, number> = { long: 24, normal: 12 };
/** decoys when settings say `decoys: true` (a number in settings is used as is) */
export const DEFAULT_DECOYS = 4;

/** vertical field of view of the virtual camera: px per degree = viewport height / V_FOV */
export const V_FOV = 70;
export const PITCH_MIN = -35;
export const PITCH_MAX = 45;

export interface ArConfig {
  seconds: number;
  pieces: number;
  size: number;
  /** ms at one spot (0 = never moves) */
  lifeMs: number;
  decoys: number;
}

export function configFor(params: DifficultyParams): ArConfig {
  const p = (params ?? {}) as Record<string, unknown>;
  const sizeKey = typeof p.piece_size === 'string' ? p.piece_size : 'normal';
  const floatKey = typeof p.float === 'string' ? p.float : 'normal';
  const decoys = p.decoys === true ? DEFAULT_DECOYS : Math.max(0, Math.floor(num(p.decoys, 0)));
  return {
    seconds: num(p.seconds, 90),
    pieces: Math.max(1, Math.floor(num(p.pieces, 10))),
    size: num(p.piece_px, PIECE_PX[sizeKey] ?? PIECE_PX.normal),
    lifeMs: Math.max(0, num(p.float_s, FLOAT_S[floatKey] ?? FLOAT_S.normal)) * 1000,
    decoys,
  };
}

export interface ArObject {
  id: number;
  kind: PieceType | DecoyType;
  decoy: boolean;
  /** centre yaw of the object's sector; it only ever moves inside centre ± spread */
  center: number;
  spread: number;
  /** offsets the moment it moves so not all pieces jump together */
  phaseMs: number;
  /** fixed spot (design preset) */
  fixed?: { yaw: number; pitch: number };
}

export interface ArLayout {
  seed: number;
  objects: ArObject[];
  lifeMs: number;
}

/** Deals pieces + decoys into equal yaw sectors all around the player (no two objects can overlap). */
export function makeLayout(cfg: ArConfig, seed: number): ArLayout {
  const r = rng(seed);
  const kinds: { kind: ArObject['kind']; decoy: boolean }[] = [];
  for (let i = 0; i < cfg.pieces; i++) kinds.push({ kind: PIECE_TYPES[i % PIECE_TYPES.length], decoy: false });
  for (let i = 0; i < cfg.decoys; i++) kinds.push({ kind: DECOY_TYPES[i % DECOY_TYPES.length], decoy: true });
  const total = kinds.length;
  const sector = 360 / total;
  const offset = r() * sector;
  // angular size of a piece on a small phone (≈ 9 px per degree) + a small gap
  const spread = Math.max(0, sector / 2 - cfg.size / 9 / 2 - 2);
  const order = shuffle(r, kinds.map((_, i) => i));
  const objects = order.map((k, s) => ({
    id: k,
    ...kinds[k],
    center: wrap360(offset + s * sector + sector / 2),
    spread,
    phaseMs: Math.floor(r() * Math.max(1, cfg.lifeMs)),
  }));
  objects.sort((a, b) => a.id - b.id);
  return { seed, objects, lifeMs: cfg.lifeMs };
}

/** Where an object is at game time `elapsedMs` (it floats to a new spot of its sector every lifeMs). */
export function objectSpot(layout: ArLayout, o: ArObject, elapsedMs: number): { yaw: number; pitch: number } {
  if (o.fixed) return o.fixed;
  const k = layout.lifeMs > 0 ? Math.floor((Math.max(0, elapsedMs) + o.phaseMs) / layout.lifeMs) : 0;
  const r = rng((layout.seed ^ Math.imul(o.id + 1, 0x9e3779b1)) + Math.imul(k, 0x85ebca6b));
  return { yaw: wrap360(o.center + (r() * 2 - 1) * o.spread), pitch: PITCH_MIN + r() * (PITCH_MAX - PITCH_MIN) };
}

export interface Viewport {
  w: number;
  h: number;
}
export const pxPerDeg = (vp: Viewport) => vp.h / V_FOV;
/** the aim ring's centre (design: 90 px ring at top calc(50% − 30px)) */
export const aimPoint = (vp: Viewport) => ({ x: vp.w / 2, y: vp.h / 2 + 15 });

/** Screen position (centre, px) of a yaw/pitch for the current view. */
export function project(spot: { yaw: number; pitch: number }, view: View, vp: Viewport): { x: number; y: number } {
  const k = pxPerDeg(vp);
  const a = aimPoint(vp);
  return { x: a.x + angleDiff(spot.yaw, view.yaw) * k, y: a.y - (spot.pitch - view.pitch) * k };
}

/** Screen position → yaw/pitch (inverse of project). */
export function unproject(x: number, y: number, view: View, vp: Viewport): { yaw: number; pitch: number } {
  const k = pxPerDeg(vp);
  const a = aimPoint(vp);
  return { yaw: wrap360(view.yaw + (x - a.x) / k), pitch: view.pitch - (y - a.y) / k };
}

export interface OnScreen {
  o: ArObject;
  x: number;
  y: number;
}

/** Objects still in play whose circle touches the screen. */
export function visibleObjects(layout: ArLayout, st: ArState, view: View, vp: Viewport, size: number, elapsedMs: number): OnScreen[] {
  const out: OnScreen[] = [];
  for (const o of layout.objects) {
    if (st.taken.includes(o.id)) continue;
    const { x, y } = project(objectSpot(layout, o, elapsedMs), view, vp);
    if (x < -size / 2 || x > vp.w + size / 2 || y < -size / 2 || y > vp.h + size / 2) continue;
    out.push({ o, x, y });
  }
  return out;
}

/** The on-screen object under a tap (nearest centre within its radius + 6 px). */
export function hitTest(list: OnScreen[], x: number, y: number, size: number): ArObject | null {
  let best: OnScreen | null = null;
  let bestD = Infinity;
  for (const s of list) {
    const d = Math.hypot(s.x - x, s.y - y);
    if (d <= size / 2 + 6 && d < bestD) {
      best = s;
      bestD = d;
    }
  }
  return best ? best.o : null;
}

export interface ArState {
  /** ids of pieces and decoys already tapped (gone from the scene) */
  taken: number[];
  collected: number;
  decoyHits: number;
  counts: Record<Category, number>;
}

export const emptyState = (): ArState => ({ taken: [], collected: 0, decoyHits: 0, counts: { leaf: 0, flower: 0, fruit: 0 } });

export type TapOutcome = 'piece' | 'decoy' | 'none';

export function tapObject(st: ArState, layout: ArLayout, id: number): { st: ArState; outcome: TapOutcome } {
  const o = layout.objects.find((x) => x.id === id);
  if (!o || st.taken.includes(id)) return { st, outcome: 'none' };
  const taken = [...st.taken, id];
  if (o.decoy) return { st: { ...st, taken, decoyHits: st.decoyHits + 1 }, outcome: 'decoy' };
  const c = CATEGORY[o.kind as PieceType];
  return { st: { ...st, taken, collected: st.collected + 1, counts: { ...st.counts, [c]: st.counts[c] + 1 } }, outcome: 'piece' };
}

/** score shown in the HUD and sent as rawScore (decoys already subtracted, never below 0) */
export const scoreOf = (st: ArState) => Math.max(0, st.collected - st.decoyHits);
export const isComplete = (st: ArState, cfg: ArConfig) => st.collected >= cfg.pieces;

export function resultOf(st: ArState, cfg: ArConfig, durationMs: number, timeUp: boolean, events: RawResult['events']): RawResult {
  return {
    rawScore: scoreOf(st),
    durationMs: Math.round(durationMs),
    events,
    extra: { pieces: cfg.pieces, collected: st.collected, decoy_hits: st.decoyHits, time_up: timeUp ? 1 : 0 },
  };
}

// ------------------------------------------------------------------ design preset (visual test)

/** The design screenshot's viewport and its 4 pieces (top-left px of the 84 px circles, design/screens/GameAR). */
export const DESIGN_VP: Viewport = { w: 390, h: 844 };
const DESIGN_PIECES: { kind: PieceType; x: number; y: number; dur: string; delay: string }[] = [
  { kind: 'joey_leaf', x: 34, y: 220, dur: '2.6s', delay: '0s' },
  { kind: 'banana_flower', x: 260, y: 250, dur: '3s', delay: '.5s' },
  { kind: 'kerri_fruit', x: 60, y: 530, dur: '2.8s', delay: '.2s' },
  { kind: 'golden_leaf', x: 270, y: 560, dur: '3.2s', delay: '.8s' },
];
export const DESIGN_ANIM: Record<number, { dur: string; delay: string }> = Object.fromEntries(DESIGN_PIECES.map((d, i) => [i, { dur: d.dur, delay: d.delay }]));

/** 10 pieces: the 4 on screen in the design + 6 already collected (3 leaves, 2 flowers, 1 fruit = "6 / 10"). */
export function designLayout(): { layout: ArLayout; st: ArState } {
  const view = { yaw: 0, pitch: 0 };
  const objects: ArObject[] = DESIGN_PIECES.map((d, i) => ({
    id: i,
    kind: d.kind,
    decoy: false,
    center: 0,
    spread: 0,
    phaseMs: 0,
    fixed: unproject(d.x + 42, d.y + 42, view, DESIGN_VP),
  }));
  const done: PieceType[] = ['joey_leaf', 'golden_leaf', 'joey_leaf', 'banana_flower', 'banana_flower', 'kerri_fruit'];
  done.forEach((kind, k) => objects.push({ id: 4 + k, kind, decoy: false, center: 180, spread: 0, phaseMs: 0, fixed: { yaw: 180, pitch: 0 } }));
  const layout: ArLayout = { seed: 0, objects, lifeMs: 0 };
  let st = emptyState();
  for (let k = 0; k < done.length; k++) st = tapObject(st, layout, 4 + k).st;
  return { layout, st };
}
