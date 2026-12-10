// Fallback for station 10 · กบกระโดดข้ามใบบัว (design/screens/FBFrog.dc.html): pure rules (no DOM).
//
// The frog sits on a giant lily pad. The next pad bobs up and down on the water across the frog's jump line; a tap
// makes the frog jump to the landing ring (always one pad-spacing to the right, on the centre line). If the next pad
// covers the ring at the moment of the tap the pad "catches" the frog (it stops bobbing and the frog lands on it,
// +1 pad crossed); otherwise the frog splashes into the water (−1 life). The pad the frog stands on sinks under its
// weight: big pads hold longer (and catch over a longer stretch of their bobbing), sink_speed scales how fast.
// Staying until the pad has sunk is also a splash. After a splash the frog climbs back onto the pad it left, which
// floats up again. The game ends when the target is reached, the lives run out, or the clock (owned by the
// renderer) runs out. rawScore = pads crossed (shared/src/rules/steps/fb_frog.ts: step = round(raw ÷ target_pads × 10)).
//
// World units are CSS px of the play frame on the design phone (390×844 → frame 364×634 inside its border); the
// renderer scales them to the real frame height. Fixed time step, so seed + the same taps = the same result.
import type { DifficultyParams, RawResult } from '@bcq/shared';
import { num, rng } from '../_shared/rng';

export const STEP_MS = 1000 / 60;
export const WORLD_W = 364;
export const WORLD_H = 634;
/** frog line (y of the landing ring) and the x where the camera keeps the frog's pad */
export const Y_MID = 330;
export const FROG_X = 100;
/** distance between two pads = length of a jump */
export const JUMP_DX = 150;
export const JUMP_MS = 380;
/** how long the frog is in the water before it climbs back */
export const SPLASH_MS = 900;
/** pad sizes (px) dealt to the course; the first pad is the biggest */
export const PAD_SIZES = [80, 95, 110, 120];
/** bobbing: amplitude (px) around the lane centre, lane centre offset (±px), period (ms) */
export const BOB_AMP = 100;
export const BOB_OFF = 30;
export const BOB_PERIOD: [number, number] = [4400, 5600];
/** hold time of a 100 px pad at sink speed 1 (ms); scales with the pad size */
export const HOLD_MS = 5600;
/** a pad catches the frog when its centre is this share of its size from the ring */
export const CATCH = 0.42;
export const DEFAULT_LIVES = 3;
/** sink_speed labels in settings → multiplier (a number in settings is used as is) */
export const SINK: Record<string, number> = { slow: 0.8, normal: 1, fast: 1.25 };

export interface FrogConfig {
  seconds: number;
  target: number;
  lives: number;
  sinkK: number;
}

export function configFor(params: DifficultyParams): FrogConfig {
  const p = (params ?? {}) as Record<string, unknown>;
  const sp = p.sink_speed;
  const sinkK = typeof sp === 'number' && sp > 0 ? sp : (SINK[String(sp ?? 'normal')] ?? 1);
  return {
    seconds: num(p.seconds, 60),
    target: Math.max(1, Math.floor(num(p.target_pads, 15))),
    lives: Math.max(1, Math.floor(num(p.lives, DEFAULT_LIVES))),
    sinkK,
  };
}

export interface Pad {
  i: number;
  /** world x of the centre */
  x: number;
  /** size (px) */
  s: number;
  /** lane centre offset from Y_MID, bobbing amplitude, period (ms), phase (rad) */
  off: number;
  amp: number;
  period: number;
  phase: number;
}

/** The course: pad 0 (start, still, biggest) and `count` more pads bobbing across the frog line. */
export function makeCourse(cfg: FrogConfig, seed: number, count = cfg.target + 80): Pad[] {
  const r = rng(seed);
  const pads: Pad[] = [{ i: 0, x: FROG_X, s: PAD_SIZES[PAD_SIZES.length - 1], off: 0, amp: 0, period: 1, phase: 0 }];
  for (let i = 1; i <= count; i++) {
    pads.push({
      i,
      x: FROG_X + i * JUMP_DX,
      s: PAD_SIZES[Math.floor(r() * PAD_SIZES.length)],
      off: Math.round((r() * 2 - 1) * BOB_OFF),
      amp: BOB_AMP,
      period: Math.round(BOB_PERIOD[0] + r() * (BOB_PERIOD[1] - BOB_PERIOD[0])),
      phase: r() * Math.PI * 2,
    });
  }
  return pads;
}

/** centre y of a free (bobbing) pad at time t (ms) */
export const padY = (pad: Pad, t: number) => Y_MID + pad.off + pad.amp * Math.sin((2 * Math.PI * t) / pad.period + pad.phase);
export const holdMs = (cfg: FrogConfig, pad: Pad) => (HOLD_MS * pad.s) / 100 / cfg.sinkK;
export const catchR = (pad: Pad) => pad.s * CATCH;
/** does the pad cover the landing ring at time t? */
export const covers = (pad: Pad, t: number) => Math.abs(padY(pad, t) - Y_MID) <= catchR(pad);

export type Phase = 'stand' | 'jump' | 'splash' | 'over';
export type OverReason = 'cleared' | 'lives';

export interface FrogState {
  /** simulation time (ms) */
  t: number;
  phase: Phase;
  /** pad the frog stands on (or jumped from) */
  at: number;
  /** y where that pad stopped when it caught the frog */
  standY: number;
  /** when the frog got onto it (hold timer start) */
  standSince: number;
  jump: { to: number; ok: boolean; t0: number; toY: number } | null;
  splash: { t0: number; x: number; y: number; reason: 'miss' | 'sank' } | null;
  crossed: number;
  lives: number;
  splashes: number;
  jumps: number;
  over: OverReason | null;
}

export const initState = (cfg: FrogConfig): FrogState => ({
  t: 0,
  phase: 'stand',
  at: 0,
  standY: Y_MID,
  standSince: 0,
  jump: null,
  splash: null,
  crossed: 0,
  lives: cfg.lives,
  splashes: 0,
  jumps: 0,
  over: null,
});

export type FrogEvent =
  | { kind: 'landed'; pad: number }
  | { kind: 'splash'; reason: 'miss' | 'sank'; x: number; y: number }
  | { kind: 'respawn' }
  | { kind: 'over'; reason: OverReason };

/** A tap: jump to the ring. Ignored unless the frog is standing on a pad. */
export function jump(course: Pad[], s: FrogState): { state: FrogState; outcome: 'ok' | 'miss' | 'ignored' } {
  if (s.phase !== 'stand') return { state: s, outcome: 'ignored' };
  const next = course[s.at + 1];
  if (!next) return { state: s, outcome: 'ignored' };
  const ok = covers(next, s.t);
  return {
    state: { ...s, phase: 'jump', jumps: s.jumps + 1, jump: { to: next.i, ok, t0: s.t, toY: ok ? padY(next, s.t) : Y_MID } },
    outcome: ok ? 'ok' : 'miss',
  };
}

function step(cfg: FrogConfig, course: Pad[], s0: FrogState, ev: FrogEvent[]): FrogState {
  const s = { ...s0, t: s0.t + STEP_MS };
  if (s.phase === 'stand') {
    if (s.t - s.standSince >= holdMs(cfg, course[s.at])) {
      ev.push({ kind: 'splash', reason: 'sank', x: course[s.at].x, y: s.standY });
      return { ...s, phase: 'splash', splash: { t0: s.t, x: course[s.at].x, y: s.standY, reason: 'sank' }, lives: s.lives - 1, splashes: s.splashes + 1 };
    }
    return s;
  }
  if (s.phase === 'jump' && s.jump && s.t - s.jump.t0 >= JUMP_MS) {
    const j = s.jump;
    if (j.ok) {
      const crossed = s.crossed + 1;
      ev.push({ kind: 'landed', pad: j.to });
      const landed: FrogState = { ...s, phase: 'stand', at: j.to, standY: j.toY, standSince: s.t, jump: null, crossed };
      if (crossed >= cfg.target) {
        ev.push({ kind: 'over', reason: 'cleared' });
        return { ...landed, phase: 'over', over: 'cleared' };
      }
      return landed;
    }
    const x = course[j.to].x;
    ev.push({ kind: 'splash', reason: 'miss', x, y: Y_MID });
    return { ...s, phase: 'splash', jump: null, splash: { t0: s.t, x, y: Y_MID, reason: 'miss' }, lives: s.lives - 1, splashes: s.splashes + 1 };
  }
  if (s.phase === 'splash' && s.splash && s.t - s.splash.t0 >= SPLASH_MS) {
    if (s.lives <= 0) {
      ev.push({ kind: 'over', reason: 'lives' });
      return { ...s, phase: 'over', over: 'lives' };
    }
    ev.push({ kind: 'respawn' });
    // back onto the pad it left, which floats up again
    return { ...s, phase: 'stand', splash: null, standSince: s.t };
  }
  return s;
}

/** Advance by dtMs of real time in fixed steps; the remainder is carried to the next call. */
export function advance(cfg: FrogConfig, course: Pad[], s0: FrogState, carryMs: number, dtMs: number) {
  let s = s0;
  let acc = carryMs + Math.max(0, dtMs);
  const events: FrogEvent[] = [];
  while (acc >= STEP_MS && s.phase !== 'over') {
    s = step(cfg, course, s, events);
    acc -= STEP_MS;
  }
  return { state: s, carryMs: s.phase === 'over' ? 0 : acc, events };
}

// ------------------------------------------------------------------ view (what the renderer draws, world px)

export interface PadView {
  i: number;
  x: number;
  y: number;
  s: number;
  /** 0 = floating … 1 = under water */
  sink: number;
  /** about to sink (last 30 % of the hold) */
  wobble: boolean;
  next: boolean;
}
export interface FrogView {
  /** frog centre (world px) */
  x: number;
  y: number;
  /** 0 on a pad … 1 at the top of a jump */
  air: number;
  inWater: boolean;
}

/** world x the camera puts at screen x 0 (follows the frog, slides during a jump) */
export function cameraX(course: Pad[], s: FrogState): number {
  const from = course[s.at].x;
  if (s.phase === 'jump' && s.jump?.ok) {
    const u = Math.min(1, (s.t - s.jump.t0) / JUMP_MS);
    return from + (course[s.jump.to].x - from) * u - FROG_X;
  }
  return from - FROG_X;
}

export function frogView(course: Pad[], s: FrogState): FrogView {
  const from = { x: course[s.at].x, y: s.standY };
  if (s.phase === 'jump' && s.jump) {
    const u = Math.min(1, (s.t - s.jump.t0) / JUMP_MS);
    const to = { x: course[s.jump.to].x, y: s.jump.toY };
    const air = 4 * u * (1 - u);
    return { x: from.x + (to.x - from.x) * u, y: from.y + (to.y - from.y) * u - 90 * air, air, inWater: false };
  }
  if (s.phase === 'splash' && s.splash) return { x: s.splash.x, y: s.splash.y, air: 0, inWater: true };
  return { ...from, air: 0, inWater: false };
}

/** pads near the frog: the one it left (sunk), its own, and the next three */
export function padViews(cfg: FrogConfig, course: Pad[], s: FrogState): PadView[] {
  const out: PadView[] = [];
  const target = s.jump?.to ?? -1;
  for (let i = Math.max(0, s.at - 1); i <= Math.min(course.length - 1, s.at + 4); i++) {
    const p = course[i];
    if (i < s.at) {
      out.push({ i, x: p.x, y: Y_MID, s: p.s, sink: 1, wobble: false, next: false });
      continue;
    }
    if (i === s.at) {
      let sink = 0;
      if (s.phase === 'stand' || s.phase === 'jump') sink = Math.min(1, (s.t - s.standSince) / holdMs(cfg, p));
      if (s.phase === 'splash' && s.splash?.reason === 'sank') sink = 1;
      out.push({ i, x: p.x, y: s.standY, s: p.s, sink: Math.min(0.85, sink * 0.6), wobble: s.phase === 'stand' && sink > 0.7, next: false });
      continue;
    }
    const caught = i === target && s.jump?.ok;
    out.push({ i, x: p.x, y: caught ? s.jump!.toY : padY(p, s.t), s: p.s, sink: 0, wobble: false, next: i === s.at + 1 });
  }
  return out;
}

export function resultOf(cfg: FrogConfig, s: FrogState, durationMs: number, timeUp: boolean, events: RawResult['events']): RawResult {
  return {
    rawScore: s.crossed,
    durationMs: Math.round(durationMs),
    livesLeft: Math.max(0, s.lives),
    events,
    extra: { target_pads: cfg.target, crossed: s.crossed, jumps: s.jumps, splashes: s.splashes, lives: cfg.lives, time_up: timeUp ? 1 : 0 },
  };
}

// ------------------------------------------------------------------ design preset (visual test)

/**
 * The design screenshot (animations frozen at 0.6 s): pads scrolled 24 px left (scroll 3 s linear), the frog at the
 * top of its hop (+60, −90), the dashed jump arc, 12 pads crossed, 2 of 3 lives, 0:36. Positions are the design's
 * top-left px in the frame.
 */
export const DESIGN = {
  crossed: 12,
  lives: 2,
  clock: 36,
  pads: [
    { x: 40, y: 330, s: 110 },
    { x: 190, y: 250, s: 120 },
    { x: 330, y: 300, s: 90 },
    { x: 200, y: 430, s: 80 },
    { x: 420, y: 200, s: 110 },
    { x: 60, y: 120, s: 70 },
  ].map((p) => ({ ...p, x: p.x - 24 })),
  frog: { left: 120, top: 210 },
  arc: { left: 90, top: 220, d: 'M10 110 Q70 -10 150 70' },
};
