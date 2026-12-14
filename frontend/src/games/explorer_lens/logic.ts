// แว่นขยาย · explorer_lens (docs/05 row ◇, design/screens/ExplorerAR.dc.html). Pure rules, no DOM.
//
// The lens frame stays in the middle of the screen. A virtual plant sits somewhere around the player; the player
// turns the phone (gyro) — or drags / uses the arrow keys when the device has no gyro — until the plant is in the
// frame, then holds still for hold_s seconds (settings.difficulty.explorer_lens[mode]) → one photo. 3 photos.
//
// Positions are in screen pixels. `view` = where the lens points (px), `target` = where the plant is (px);
// the plant is drawn at (target − view) from the lens centre.
//
// Each photo scores 0..1 = stillness × framing (shared/src/rules/steps/explorer_lens.ts, step_rules
// {type:'steadiness', shots}): the time-weighted mean of both over the hold. The server turns
// RawResult.extra.shots (one score per photo) into the step: round(mean(shots padded with 0 to `shots`) × 10).
import type { DifficultyParams, CompactEventLog, RawResult } from '@bcq/shared';
import { num } from '../_shared/rng';

export type FrameSize = 'wide' | 'standard' | 'narrow';

/** Outer diameter (px) of the lens per frame setting (standard = the design's 260 px lens). */
export const FRAME_PX: Record<FrameSize, number> = { wide: 300, standard: 260, narrow: 220 };
/** gold rim width of the lens (design: 10 px border) */
export const RIM_PX = 10;
/** The plant counts as "in the frame" within this share of the lens' inner radius… */
export const TOLERANCE_K = 0.75;
/** …and framing is perfect (1) within this share of that tolerance (a centred plant need not be pixel-exact). */
export const DEAD_ZONE_K = 0.15;
/** Stillness: view speed (px/s) up to STILL_DEAD_PX_S = perfectly still (hand tremor), STILL_MAX_PX_S and above = 0. */
export const STILL_DEAD_PX_S = 20;
export const STILL_MAX_PX_S = 200;
/** speed is measured over this window */
export const SPEED_WINDOW_MS = 300;
/** a frame longer than this (tab throttled) counts as this long */
export const MAX_DT_MS = 100;

export interface LensConfig {
  frame: FrameSize;
  /** outer lens diameter (px) */
  lensPx: number;
  /** inner radius of the glass (px) */
  innerR: number;
  /** distance (px) from the lens centre within which the plant is in the frame */
  tolPx: number;
  holdMs: number;
  shots: number;
  /** optional time limit (settings may add `seconds`); null = no limit (the player ends with "ดูผล") */
  seconds: number | null;
}

export function configFor(params: DifficultyParams | undefined): LensConfig {
  const p = params ?? {};
  const frame: FrameSize = p.frame === 'wide' || p.frame === 'narrow' || p.frame === 'standard' ? p.frame : 'standard';
  const lensPx = FRAME_PX[frame];
  const innerR = lensPx / 2 - RIM_PX;
  const holdS = Math.max(0.2, num(p.hold_s, 2));
  const shots = Math.max(1, Math.round(num(p.shots, 3)));
  const sec = num(p.seconds, 0);
  return { frame, lensPx, innerR, tolPx: innerR * TOLERANCE_K, holdMs: holdS * 1000, shots, seconds: sec > 0 ? sec : null };
}

export interface Vec {
  x: number;
  y: number;
}
export interface Sample extends Vec {
  t: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);

/** 1 when the plant is (nearly) centred, falling linearly to 0 at the edge of the tolerance. */
export function framingScore(d: number, cfg: Pick<LensConfig, 'tolPx'>): number {
  const dead = cfg.tolPx * DEAD_ZONE_K;
  if (d <= dead) return 1;
  return clamp01((cfg.tolPx - d) / (cfg.tolPx - dead));
}

/** 1 when still (≤ STILL_DEAD_PX_S), 0 at STILL_MAX_PX_S and faster. */
export function stillnessScore(speedPxS: number): number {
  if (!(speedPxS > STILL_DEAD_PX_S)) return 1;
  return clamp01((STILL_MAX_PX_S - speedPxS) / (STILL_MAX_PX_S - STILL_DEAD_PX_S));
}

/** View speed (px/s): path length of the samples inside the window ÷ the window. */
export function speedOf(trail: Sample[], now: number, windowMs = SPEED_WINDOW_MS): number {
  let len = 0;
  for (let i = 1; i < trail.length; i++) {
    if (trail[i].t < now - windowMs) continue;
    len += dist(trail[i], trail[i - 1]);
  }
  return (len * 1000) / windowMs;
}

export interface HoldAcc {
  /** in-frame still time so far (ms) */
  ms: number;
  /** time-weighted sums over the hold */
  w: number;
  still: number;
  frame: number;
}
const emptyHold = (): HoldAcc => ({ ms: 0, w: 0, still: 0, frame: 0 });

export interface LensState {
  /** score 0..1 of every photo taken */
  shots: number[];
  /** plant position (px, same space as the view) */
  target: Vec;
  hold: HoldAcc;
  trail: Sample[];
  /** smoothed stillness for the bar under the lens (0..1) */
  steady: number;
  inFrame: boolean;
}

export function initialState(view: Vec, target: Vec): LensState {
  return { shots: [], target, hold: emptyHold(), trail: [{ ...view, t: 0 }], steady: 1, inFrame: false };
}

/** Score of a finished hold: mean stillness × mean framing (time-weighted). */
export function holdScore(h: HoldAcc): number {
  if (h.w <= 0) return 0;
  return clamp01(h.still / h.w) * clamp01(h.frame / h.w);
}

export const holdProgress = (st: LensState, cfg: LensConfig) => clamp01(st.hold.ms / cfg.holdMs);
/** whole seconds still to hold (the "นิ่ง… 2" countdown) */
export const holdLeftS = (st: LensState, cfg: LensConfig) => Math.max(1, Math.ceil((cfg.holdMs - st.hold.ms) / 1000));
export const isDone = (st: LensState, cfg: LensConfig) => st.shots.length >= cfg.shots;

/** After a sensor gap (pause, permission prompt): forget the old samples so the jump does not count as shaking. */
export function resetTrail(st: LensState, view: Vec, now: number): LensState {
  return { ...st, trail: [{ ...view, t: now }] };
}

/**
 * One frame. `view` = where the lens points now, `now` = ms clock, `dtMs` = time since the last frame.
 * In the frame → the hold grows (unless moving faster than STILL_MAX_PX_S: it waits); out of the frame → it restarts.
 * Returns `shot` (the photo's score) when the hold completes; the caller then places the next plant (placeTarget).
 */
export function tick(st: LensState, cfg: LensConfig, view: Vec, now: number, dtMs: number): { st: LensState; shot?: number } {
  if (isDone(st, cfg)) return { st };
  const dt = Math.max(0, Math.min(MAX_DT_MS, dtMs));
  const trail = [...st.trail.filter((s) => s.t >= now - SPEED_WINDOW_MS - 50), { ...view, t: now }];
  const speed = speedOf(trail, now);
  const still = stillnessScore(speed);
  const steady = st.steady + (still - st.steady) * Math.min(1, dt / 150);
  const d = dist(st.target, view);
  const inFrame = d <= cfg.tolPx;
  let hold = st.hold;
  if (!inFrame) hold = emptyHold();
  else if (speed <= STILL_MAX_PX_S && dt > 0) {
    hold = { ms: hold.ms + dt, w: hold.w + dt, still: hold.still + dt * still, frame: hold.frame + dt * framingScore(d, cfg) };
  }
  if (hold.ms >= cfg.holdMs) {
    const shot = holdScore(hold);
    return { st: { ...st, shots: [...st.shots, shot], hold: emptyHold(), trail, steady, inFrame }, shot };
  }
  return { st: { ...st, hold, trail, steady, inFrame } };
}

/** Where the plant may appear, as offsets from the lens centre (px): keeps it on screen, clear of HUD and buttons. */
export interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * Next plant position: outside the frame (the player has to aim) but on screen, at a random angle.
 * `r` = random 0..1 (seeded in tests / the Lab).
 */
export function placeTarget(view: Vec, cfg: LensConfig, bounds: Bounds, r: () => number): Vec {
  const minD = cfg.tolPx + 30;
  const maxD = cfg.tolPx + 110;
  const clampX = (v: number) => Math.max(bounds.minX, Math.min(bounds.maxX, v));
  const clampY = (v: number) => Math.max(bounds.minY, Math.min(bounds.maxY, v));
  let best: Vec = { x: clampX(minD), y: 0 };
  let bestD = -1;
  for (let i = 0; i < 12; i++) {
    const a = r() * Math.PI * 2;
    const d = minD + r() * (maxD - minD);
    const o = { x: clampX(Math.cos(a) * d), y: clampY(Math.sin(a) * d) };
    const od = Math.hypot(o.x, o.y);
    if (od >= minD) return { x: view.x + o.x, y: view.y + o.y };
    if (od > bestD) {
      best = o;
      bestD = od;
    }
  }
  return { x: view.x + best.x, y: view.y + best.y };
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * RawResult for onEnd. extra.shots = score of each photo taken (0..1; the server pads missing photos with 0),
 * rawScore = mean over `shots` photos in percent (0..100), finishedLevels = photos taken.
 */
export function resultOf(st: LensState, cfg: LensConfig, durationMs: number, timeUp: boolean, events?: CompactEventLog): RawResult {
  const shots = st.shots.slice(0, cfg.shots).map((s) => round3(clamp01(s)));
  const mean = shots.reduce((a, b) => a + b, 0) / cfg.shots;
  return {
    rawScore: Math.round(mean * 100),
    durationMs: Math.max(0, Math.round(durationMs)),
    finishedLevels: shots.length,
    events,
    extra: { shots, shots_taken: shots.length, time_up: timeUp ? 1 : 0 },
  };
}

/** The design screenshot: photo 1 saved, photo 2 held for 2/3 of its time, plant centred, steadiness 78 %. */
export function designState(cfg: LensConfig): LensState {
  const st = initialState({ x: 0, y: 0 }, { x: 0, y: 0 });
  const ms = (cfg.holdMs * 2) / 3;
  return { ...st, shots: [1], hold: { ms, w: ms, still: ms, frame: ms }, steady: 0.78, inFrame: true };
}
