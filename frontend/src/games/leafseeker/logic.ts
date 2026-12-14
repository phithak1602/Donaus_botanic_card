// Station 2 · ส่องใบหาแมลง 3D (design/screens/G2LeafSeeker.dc.html) — rules only, no DOM, no Three.js.
// Rotate / zoom a horsetail clump and tap the camouflaged bugs. A wrong tap on the plant costs
// difficulty.leafseeker.wrong_tap_penalty_s seconds; hints unlock every hint_after_s seconds (none when null).
// rawScore = bugs found → step = count (settings.step_rules.leafseeker {type:'count', max}).
import type { DifficultyParams, RawResult } from '@bcq/shared';
import { num, rng, shuffle } from '../_shared/rng';

export type Vec3 = [number, number, number];

// ------------------------------------------------------------------ settings → config

export interface Config {
  seconds: number;
  bugs: number;
  /** seconds between hints (game clock); null = no hint button */
  hintAfterS: number | null;
  penaltyS: number;
  /** 0 (plain) … 1 (blends into the stems) */
  camouflage: number;
}

/** settings.difficulty.leafseeker.camouflage: "strong" (hard), a number 0..1, or absent = standard */
export function camouflageLevel(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, Math.min(1, v));
  if (v === 'strong') return 0.8;
  if (v === 'light' || v === 'weak') return 0.25;
  return 0.5;
}

export function configFor(params: DifficultyParams): Config {
  const p = params as Record<string, unknown>;
  const hint = p.hint_after_s;
  return {
    seconds: Math.max(1, num(p.seconds, 90)),
    bugs: Math.max(1, Math.min(20, Math.round(num(p.bugs, 10)))),
    hintAfterS: typeof hint === 'number' && Number.isFinite(hint) && hint > 0 ? hint : null,
    penaltyS: Math.max(0, num(p.wrong_tap_penalty_s, 5)),
    camouflage: camouflageLevel(p.camouflage),
  };
}

/** How a bug sprite looks at a camouflage level: tint = share of stem green mixed in, scale of the sprite. */
export function bugLook(camouflage: number) {
  const c = Math.max(0, Math.min(1, camouflage));
  return { tint: 0.15 + 0.6 * c, scale: 1 - 0.25 * c };
}

// ------------------------------------------------------------------ vector helpers

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: Vec3): Vec3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const dist = (a: Vec3, b: Vec3) => len(sub(a, b));

/** shortest distance between segments p1-q1 and p2-q2 (Ericson, Real-Time Collision Detection 5.1.9) */
export function segSegDist(p1: Vec3, q1: Vec3, p2: Vec3, q2: Vec3): number {
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2);
  const a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r);
  const EPS = 1e-9;
  let s: number, t: number;
  if (a <= EPS && e <= EPS) return dist(p1, p2);
  if (a <= EPS) {
    s = 0;
    t = Math.max(0, Math.min(1, f / e));
  } else {
    const c = dot(d1, r);
    if (e <= EPS) {
      t = 0;
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = dot(d1, d2), den = a * e - b * b;
      s = den !== 0 ? Math.max(0, Math.min(1, (b * f - c * e) / den)) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }
  return dist(add(p1, scale(d1, s)), add(p2, scale(d2, t)));
}

// ------------------------------------------------------------------ the clump (generated model)

export type TipKind = 'cone' | 'bud';

export interface Stem {
  base: Vec3;
  /** unit direction of the stem axis */
  dir: Vec3;
  segLen: number;
  segments: number;
  radius: number;
  tip: TipKind;
}

export interface Clump {
  stems: Stem[];
  /** orbit target height and the clump's size (for framing the camera) */
  height: number;
  width: number;
}

/** [azimuth°, lean°, segments, tip] of each stem; azimuth 0 = toward the default camera (+z), 90 = right (+x) */
const STEMS: [number, number, number, TipKind][] = [
  [0, 2, 8, 'cone'],
  [205, 16, 7, 'cone'],
  [150, 19, 6, 'bud'],
  [272, 22, 6, 'cone'],
  [88, 21, 6, 'bud'],
  [28, 17, 5, 'cone'],
  [322, 24, 5, 'bud'],
  [115, 12, 7, 'bud'],
];
export const SEG_LEN = 0.4;
export const STEM_R = 0.075;

/** The low-poly clump built in code until models/horsetail_clump.glb exists (assets/ASSETS-STATUS.md row 33). */
export function makeClump(): Clump {
  const stems: Stem[] = STEMS.map(([azDeg, leanDeg, segments, tip], i) => {
    const az = (azDeg * Math.PI) / 180, lean = (leanDeg * Math.PI) / 180;
    const out: Vec3 = [Math.sin(az), 0, Math.cos(az)];
    return {
      base: i === 0 ? [0, 0, 0] : scale(out, 0.09),
      dir: norm([Math.sin(lean) * out[0], Math.cos(lean), Math.sin(lean) * out[2]]),
      segLen: SEG_LEN,
      segments,
      radius: i === 0 ? STEM_R * 1.12 : STEM_R,
      tip,
    };
  });
  let top = 0, wide = 0;
  for (const s of stems) {
    const end = stemPoint(s, s.segments);
    top = Math.max(top, end[1]);
    wide = Math.max(wide, Math.hypot(end[0], end[2]));
  }
  return { stems, height: top + 0.35, width: 2 * wide + 0.7 };
}

/** point on the stem axis at k segments from the base (k may be fractional) */
export const stemPoint = (s: Stem, k: number): Vec3 => add(s.base, scale(s.dir, s.segLen * k));

/** two unit vectors perpendicular to the stem axis */
export function stemBasis(s: Stem): { u: Vec3; v: Vec3 } {
  const ref: Vec3 = Math.abs(s.dir[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = norm(cross(ref, s.dir));
  // keep u pointing roughly to +x so angle 0 of every stem has a similar meaning
  const uu = u[0] < 0 ? scale(u, -1) : u;
  return { u: uu, v: norm(cross(s.dir, uu)) };
}

/** A spot where a bug can sit: point on a surface + outward normal. A .glb clump supplies its own. */
export interface Anchor {
  stem: number;
  seg: number;
  p: Vec3;
  n: Vec3;
}

/** Candidate spots: the middle of every stem segment except the lowest one, every 60° around the stem. */
export function clumpAnchors(c: Clump, around = 6): Anchor[] {
  const out: Anchor[] = [];
  c.stems.forEach((s, si) => {
    const { u, v } = stemBasis(s);
    for (let seg = 1; seg < s.segments; seg++) {
      const axis = stemPoint(s, seg + 0.5);
      for (let k = 0; k < around; k++) {
        const a = (k / around) * Math.PI * 2 + (seg % 2) * (Math.PI / around);
        const n = norm(add(scale(u, Math.cos(a)), scale(v, Math.sin(a))));
        out.push({ stem: si, seg, p: add(axis, scale(n, s.radius)), n });
      }
    }
  });
  return out;
}

/** Can a bug at this anchor be seen by a camera looking straight at it along its normal (no other stem in front)? */
export function visibleFromNormal(a: Anchor, c: Clump, lift = 0.1, reach = 6, margin = 0.06): boolean {
  const from = add(a.p, scale(a.n, lift));
  const to = add(a.p, scale(a.n, reach));
  return c.stems.every((s, i) => i === a.stem || segSegDist(from, to, s.base, stemPoint(s, s.segments + 0.6)) > s.radius + margin);
}

// ------------------------------------------------------------------ bugs

export type BugKind = 'fly' | 'ant';

export interface Bug {
  id: number;
  kind: BugKind;
  stem: number;
  /** surface point + outward normal */
  p: Vec3;
  n: Vec3;
  /** sprite size (world units) and its rotation on screen */
  size: number;
  rot: number;
}

export const BUG_SIZE = 0.3;
export const MIN_BUG_GAP = 0.45;

/** Seeded placement of `count` bugs on anchors that are visible from their own side, spread over the clump. */
export function placeBugs(anchors: Anchor[], clump: Clump, count: number, seed: number, camouflage = 0.5): Bug[] {
  const r = rng(seed);
  const ok = anchors.filter((a) => visibleFromNormal(a, clump));
  const pool = shuffle(r, ok.length >= count ? ok : anchors);
  const size = BUG_SIZE * bugLook(camouflage).scale;
  let gap = MIN_BUG_GAP;
  let perStem = Math.max(2, Math.ceil(count / Math.max(1, clump.stems.length)) + 1);
  let picked: Anchor[] = [];
  for (let attempt = 0; attempt < 12; attempt++) {
    picked = [];
    const onStem = new Map<number, number>();
    for (const a of pool) {
      if (picked.length >= count) break;
      if ((onStem.get(a.stem) ?? 0) >= perStem) continue;
      if (picked.some((b) => dist(a.p, b.p) < gap)) continue;
      picked.push(a);
      onStem.set(a.stem, (onStem.get(a.stem) ?? 0) + 1);
    }
    if (picked.length >= count) break;
    gap *= 0.8;
    perStem++;
  }
  return picked.slice(0, count).map((a, id) => ({
    id,
    kind: r() < 0.5 ? 'fly' : 'ant',
    stem: a.stem,
    p: a.p,
    n: a.n,
    size,
    rot: (r() - 0.5) * 1.2,
  }));
}

/** where the sprite centre sits: lifted off the surface so it is not cut by the stem */
export const bugCenter = (b: Bug): Vec3 => add(b.p, scale(b.n, b.size * 0.42));

// ------------------------------------------------------------------ camera (orbit around the clump)

export interface View {
  /** azimuth (rad, 0 = +z), polar angle from +y (rad), zoom factor, orbit target height */
  az: number;
  pol: number;
  zoom: number;
  ty: number;
}

export const POL_MIN = 0.5;
export const POL_MAX = 2.25;
export const ZOOM_MIN = 0.8;
export const ZOOM_MAX = 2.4;
export const RAD_PER_PX = 0.009;
/** keyboard steps */
export const KEY_ROT = Math.PI / 12;
export const KEY_ZOOM = 1.2;

export const defaultView = (c: Clump): View => ({ az: 0, pol: Math.PI / 2 - 0.06, zoom: 1, ty: c.height * 0.47 });

export function clampView(v: View, c: Clump): View {
  const az = ((((v.az + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
  return {
    az,
    pol: Math.max(POL_MIN, Math.min(POL_MAX, v.pol)),
    zoom: Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, v.zoom)),
    ty: Math.max(c.height * 0.15, Math.min(c.height * 0.9, v.ty)),
  };
}

/** drag by (dx, dy) css px: drag right turns the clump right (camera goes left), drag down tilts to look from above */
export const rotateBy = (v: View, c: Clump, dx: number, dy: number): View => clampView({ ...v, az: v.az - dx * RAD_PER_PX, pol: v.pol - dy * RAD_PER_PX }, c);

export const zoomBy = (v: View, c: Clump, f: number): View => clampView({ ...v, zoom: v.zoom * f }, c);

/** vertical pan (world units, + = look higher) */
export const panBy = (v: View, c: Clump, dy: number): View => clampView({ ...v, ty: v.ty + dy }, c);

/**
 * Camera distance at zoom 1 for a canvas of aspect w/h (vertical fov in degrees): the clump fills `fillH` of the
 * canvas height (design: the plant is drawn ~405 px tall in a 674 px frame) and at most `fillW` of its width.
 */
export function fitDistance(c: Clump, aspect: number, fovDeg: number, fillH = 0.6, fillW = 0.85): number {
  const half = Math.tan(((fovDeg / 2) * Math.PI) / 180);
  const byH = c.height / fillH / (2 * half);
  const byW = c.width / fillW / (2 * half * Math.max(0.1, aspect));
  return Math.max(byH, byW);
}

export function cameraPos(v: View, distance: number): Vec3 {
  const d = distance / v.zoom;
  return [d * Math.sin(v.pol) * Math.sin(v.az), v.ty + d * Math.cos(v.pol), d * Math.sin(v.pol) * Math.cos(v.az)];
}

/** the view that looks at a bug from its own side (hint) */
export function viewFacing(b: Bug, v: View, c: Clump): View {
  return clampView({ ...v, az: Math.atan2(b.n[0], b.n[2]), pol: Math.acos(Math.max(-1, Math.min(1, b.n[1]))), ty: b.p[1] }, c);
}

/** shortest signed angle a → b */
export const angleTo = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** interpolate views (az along the short way), t 0..1 */
export function lerpView(a: View, b: View, t: number): View {
  const k = Math.max(0, Math.min(1, t));
  return { az: a.az + angleTo(a.az, b.az) * k, pol: a.pol + (b.pol - a.pol) * k, zoom: a.zoom + (b.zoom - a.zoom) * k, ty: a.ty + (b.ty - a.ty) * k };
}

/** does the bug's side face the camera? (found marks of bugs behind the clump are drawn faded) */
export const facesCamera = (b: Bug, cam: Vec3) => dot(b.n, norm(sub(cam, b.p))) > 0;

// ------------------------------------------------------------------ play state

export interface Play {
  /** ids of found bugs, in the order found */
  found: number[];
  misses: number;
  penaltyMs: number;
  hintsUsed: number;
  /** bug shown by the last hint until it is found */
  hint: number | null;
  status: 'play' | 'won';
}

export const newPlay = (): Play => ({ found: [], misses: 0, penaltyMs: 0, hintsUsed: 0, hint: null, status: 'play' });

/** ms left on the clock: wrong taps take time off */
export const timeLeftMs = (cfg: Config, play: Play, elapsedMs: number) => Math.max(0, cfg.seconds * 1000 - elapsedMs - play.penaltyMs);

/** a tap is never smaller than this radius around a bug (css px): 56 px target ≥ 44 px guideline */
export const MIN_HIT_RADIUS_PX = 28;

/** what the renderer measured for one bug at the tap point */
export interface TapCandidate {
  id: number;
  /** distance (css px) from the tap to the bug's screen centre */
  distPx: number;
  /** hit radius for this bug (css px): its drawn radius, at least MIN_HIT_RADIUS_PX */
  radiusPx: number;
  /** in front of the camera and not hidden behind a stem */
  visible: boolean;
}

export type TapOutcome = { type: 'found'; id: number } | { type: 'wrong' } | { type: 'none' };

/**
 * One tap. The nearest visible, not yet found bug within its hit radius is found. A tap on an already found bug
 * or on empty air (not on the plant) does nothing. Any other tap on the plant is a wrong tap: −penaltyS seconds.
 */
export function resolveTap(play: Play, cfg: Config, cands: TapCandidate[], onPlant: boolean): { play: Play; outcome: TapOutcome } {
  if (play.status !== 'play') return { play, outcome: { type: 'none' } };
  const near = cands.filter((c) => c.visible && c.distPx <= Math.max(MIN_HIT_RADIUS_PX, c.radiusPx)).sort((a, b) => a.distPx - b.distPx);
  const hit = near.find((c) => !play.found.includes(c.id));
  if (hit) {
    const found = [...play.found, hit.id];
    return {
      play: { ...play, found, hint: play.hint === hit.id ? null : play.hint, status: found.length >= cfg.bugs ? 'won' : 'play' },
      outcome: { type: 'found', id: hit.id },
    };
  }
  if (near.length || !onPlant) return { play, outcome: { type: 'none' } };
  return { play: { ...play, misses: play.misses + 1, penaltyMs: play.penaltyMs + cfg.penaltyS * 1000 }, outcome: { type: 'wrong' } };
}

// ------------------------------------------------------------------ hints

/** hints ready to use: one more every hintAfterS seconds of play, minus those used */
export function hintsReady(cfg: Config, play: Play, elapsedMs: number): number {
  if (cfg.hintAfterS == null || play.status !== 'play') return 0;
  return Math.max(0, Math.floor(elapsedMs / (cfg.hintAfterS * 1000)) - play.hintsUsed);
}

/** seconds until the next hint unlocks (0 when one is ready, null without hints) */
export function hintUnlockInS(cfg: Config, play: Play, elapsedMs: number): number | null {
  if (cfg.hintAfterS == null) return null;
  if (hintsReady(cfg, play, elapsedMs) > 0) return 0;
  const at = (play.hintsUsed + 1) * cfg.hintAfterS * 1000;
  return Math.max(0, Math.ceil((at - elapsedMs) / 1000));
}

/** unfound bugs ordered by how little the camera has to turn to face them */
export function hintOrder(bugs: Bug[], play: Play, cam: Vec3, target: Vec3): number[] {
  const look = norm(sub(cam, target));
  return bugs
    .filter((b) => !play.found.includes(b.id))
    .map((b) => ({ id: b.id, d: dot(b.n, look) }))
    .sort((a, b) => b.d - a.d || a.id - b.id)
    .map((x) => x.id);
}

/** take a hint on the first bug of `order` (from hintOrder) */
export function takeHint(play: Play, cfg: Config, elapsedMs: number, order: number[]): Play {
  if (hintsReady(cfg, play, elapsedMs) <= 0) return play;
  const id = order.find((i) => !play.found.includes(i));
  if (id == null) return play;
  return { ...play, hintsUsed: play.hintsUsed + 1, hint: id };
}

// ------------------------------------------------------------------ result

export function result(play: Play, cfg: Config, o: { elapsedMs: number; timeUp: boolean }): RawResult {
  return {
    rawScore: play.found.length,
    durationMs: Math.round(o.elapsedMs),
    extra: {
      found: play.found.length,
      bugs: cfg.bugs,
      misses: play.misses,
      penalty_s: Math.round(play.penaltyMs / 1000),
      hints_used: play.hintsUsed,
      time_up: o.timeUp ? 1 : 0,
    },
  };
}

// ------------------------------------------------------------------ design screenshot (preset 'design')

/** G2LeafSeeker.webp: 6/10 found, 0:47 left, one wrong tap just made (−5 วิ), one hint ready, front view */
export const DESIGN = {
  found: 6,
  secondsLeft: 47,
  misses: 1,
  hintsReady: 1,
  /** found / wrong marks inside the design's 320×420 plant box (px) */
  marks: [
    { x: 116, y: 238, ok: true },
    { x: 214, y: 150, ok: true },
    { x: 252, y: 230, ok: false },
  ],
  /** "-5 วิ" in the frame (px) */
  minus: { x: 250, y: 120 },
};

export function designPlay(cfg: Config): Play {
  return { ...newPlay(), found: Array.from({ length: Math.min(DESIGN.found, cfg.bugs) }, (_, i) => i), misses: DESIGN.misses, penaltyMs: DESIGN.misses * cfg.penaltyS * 1000 };
}
