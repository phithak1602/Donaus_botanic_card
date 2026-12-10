// Fallback for station 10 (option) · บรรทุกบนบัวกระด้ง (design/screens/FBLotusLoad.dc.html): pure rules + a small
// deterministic physics step (no DOM, no physics library).
//
// An item hangs on a rope from a trolley that rides back and forth above a giant lily pad, swinging a little
// (pendulum). A tap lets it go: it keeps the trolley's and the swing's speed, falls under gravity (hard: the wind
// pushes it sideways) and lands on the pad or on the items already there (the renderer shows where it will land).
// An item that lands far off the centre of the item below, or on a heap that is already high, slides down beside
// it, so loads spread over the pad. The pad tilts
// toward the heavier side (torque of the items about its centre, a damped spring = buoyancy) and wobbles after each
// landing. Tilting past the limit makes the outermost item on the low side (and what rests on it) slide into the
// water (−1 life); an item that misses the pad falls into the water (−1 life). The game ends when the target number
// of items is on the pad, when the lives run out, or when the clock (owned by the renderer) runs out.
// rawScore = items on the pad (shared/src/rules/steps/fb_lotusload.ts: step = round(raw ÷ target_items × 10)).
//
// World units are CSS px of the play frame on the design phone (390×844 → frame 364×634 inside its border); the
// renderer scales them. Fixed time step, so seed + the same taps at the same times = the same result.
import type { DifficultyParams, RawResult } from '@bcq/shared';
import { num, rng } from '../_shared/rng';

export const STEP_MS = 1000 / 60;
export const WORLD_W = 364;
export const WORLD_H = 634;
export const CX = WORLD_W / 2;
/** rope length: trolley (top edge) → centre of the hanging item */
export const ROPE_R = 100;
/** trolley: travel either side of the centre (px) and period (ms) */
export const TROLLEY_AMP = 105;
export const TROLLEY_MS = 4200;
/** pendulum (design: swing ±12°, 1.8 s): amplitude (rad) and period (ms) */
export const SWING_AMP = (12 * Math.PI) / 180;
export const SWING_MS = 1800;
/** pad: surface centre (where items stand), tilt pivot (bottom of the pad), half width that can hold items */
export const SURFACE_Y = 376;
export const PAD_PIVOT_Y = 442;
export const PAD_HALF = 130;
/** below this (world y) a falling item is in the water */
export const WATER_Y = 470;
export const GRAVITY = 2400;
/** tilt (degrees) of the pad per unit of torque (mass × px), spring and damping of its wobble */
export const TILT_PER_TORQUE = 1 / 40;
export const TIP_DEG = 12;
export const WOBBLE_W = (2 * Math.PI) / 1.6;
export const WOBBLE_ZETA = 0.4;
/** angular kick (deg/s) per mass × px of a landing */
export const IMPACT = 0.06;
export const TIP_COOLDOWN_MS = 900;
export const RELOAD_MS = 450;
/** an item resting more than this share of the lower item's width off its centre slides down beside it */
export const SLIDE_SHARE = 0.25;
/** a heap does not grow higher than this (px above the pad): an item that would rest higher rolls down the side */
export const MAX_HEIGHT = 200;
/** wind (hard): sideways acceleration (px/s²) and its period (ms) */
export const WIND_ACC = 240;
export const WIND_MS = 5200;
export const DEFAULT_LIVES = 3;

export type ItemKind = 'pot' | 'rock' | 'cactus' | 'frog' | 'thanaka' | 'boll';
/** size (px, as in the design) and mass of each item; h = height that counts when stacking (pictures overlap) */
export const ITEMS: Record<ItemKind, { w: number; h: number; img: number; m: number }> = {
  pot: { w: 70, h: 56, img: 70, m: 2 },
  rock: { w: 80, h: 50, img: 62, m: 3 },
  cactus: { w: 60, h: 52, img: 60, m: 2 },
  frog: { w: 60, h: 48, img: 56, m: 1 },
  thanaka: { w: 78, h: 48, img: 56, m: 1.5 },
  boll: { w: 60, h: 48, img: 56, m: 1 },
};
export const KINDS = Object.keys(ITEMS) as ItemKind[];

export interface LoadConfig {
  seconds: number;
  target: number;
  lives: number;
  wind: number;
}

export function configFor(params: DifficultyParams): LoadConfig {
  const p = (params ?? {}) as Record<string, unknown>;
  const w = p.wind;
  return {
    seconds: num(p.seconds, 60),
    target: Math.max(1, Math.floor(num(p.target_items, 10))),
    lives: Math.max(1, Math.floor(num(p.lives, DEFAULT_LIVES))),
    wind: w === true ? WIND_ACC : typeof w === 'number' && w > 0 ? w : 0,
  };
}

export interface Course {
  /** items in the order they come to the hook (the first is the design's pot) */
  seq: ItemKind[];
  /** wind phase (rad) */
  windPhase: number;
}

export function makeCourse(seed: number, count = 200): Course {
  const r = rng(seed);
  const seq: ItemKind[] = ['pot'];
  while (seq.length < count) seq.push(KINDS[Math.floor(r() * KINDS.length)]);
  return { seq, windPhase: r() * Math.PI * 2 };
}

/** trolley x (world) and speed (px/s) */
export const trolleyX = (t: number) => CX + TROLLEY_AMP * Math.sin((2 * Math.PI * t) / TROLLEY_MS);
export const trolleyV = (t: number) => ((TROLLEY_AMP * 2 * Math.PI) / TROLLEY_MS) * 1000 * Math.cos((2 * Math.PI * t) / TROLLEY_MS);
/** pendulum angle (rad, + = to the right) and angular speed (rad/s) */
export const swingAt = (t: number) => SWING_AMP * Math.sin((2 * Math.PI * t) / SWING_MS);
export const swingSpeed = (t: number) => ((SWING_AMP * 2 * Math.PI) / SWING_MS) * 1000 * Math.cos((2 * Math.PI * t) / SWING_MS);
/** centre of the hanging item (world) */
export const hookPos = (t: number) => ({ x: trolleyX(t) + ROPE_R * Math.sin(swingAt(t)), y: ROPE_R * Math.cos(swingAt(t)) });
export const windAt = (cfg: LoadConfig, course: Course, t: number) => (cfg.wind ? cfg.wind * Math.sin((2 * Math.PI * t) / WIND_MS + course.windPhase) : 0);

/** an item on the pad, in pad coordinates: u = along the pad from its centre (+ right), v = height of its bottom */
export interface Placed {
  id: number;
  kind: ItemKind;
  u: number;
  v: number;
}

export type Phase = 'ready' | 'falling' | 'reload' | 'over';
export type OverReason = 'cleared' | 'lives';

export interface LoadState {
  t: number;
  phase: Phase;
  /** index in course.seq of the item on the hook (or falling) */
  next: number;
  falling: { kind: ItemKind; x: number; y: number; vx: number; vy: number } | null;
  reloadAt: number;
  items: Placed[];
  /** pad tilt (degrees, + = right side down) and its speed (deg/s) */
  tilt: number;
  tiltV: number;
  tipUntil: number;
  lives: number;
  /** items that landed on the pad (also those that later slid off) */
  placed: number;
  missed: number;
  slid: number;
  drops: number;
  over: OverReason | null;
}

export const initState = (cfg: LoadConfig): LoadState => ({
  t: 0,
  phase: 'ready',
  next: 0,
  falling: null,
  reloadAt: 0,
  items: [],
  tilt: 0,
  tiltV: 0,
  tipUntil: 0,
  lives: cfg.lives,
  placed: 0,
  missed: 0,
  slid: 0,
  drops: 0,
  over: null,
});

export const torque = (items: Placed[]) => items.reduce((n, it) => n + ITEMS[it.kind].m * it.u, 0);
export const totalMass = (items: Placed[]) => items.reduce((n, it) => n + ITEMS[it.kind].m, 0);
/** where the pad would rest with this load (degrees) */
export const restTilt = (items: Placed[]) => torque(items) * TILT_PER_TORQUE;

/** world → pad coordinates for a pad tilted by `tilt` degrees */
export function toPad(x: number, y: number, tilt: number) {
  const a = (-tilt * Math.PI) / 180;
  const dx = x - CX;
  const dy = y - PAD_PIVOT_Y;
  const rx = dx * Math.cos(a) - dy * Math.sin(a);
  const ry = dx * Math.sin(a) + dy * Math.cos(a) + PAD_PIVOT_Y;
  return { u: rx, v: SURFACE_Y - ry };
}
/** pad → world */
export function toWorld(u: number, v: number, tilt: number) {
  const a = (tilt * Math.PI) / 180;
  const dx = u;
  const dy = SURFACE_Y - v - PAD_PIVOT_Y;
  return { x: CX + dx * Math.cos(a) - dy * Math.sin(a), y: PAD_PIVOT_Y + dx * Math.sin(a) + dy * Math.cos(a) };
}

/** what an item of width w centred at u would rest on: the highest item under its middle part, or the pad */
export function supportAt(items: Placed[], u: number, w: number): { v: number; by: Placed | null } | null {
  let best: { v: number; by: Placed | null } | null = Math.abs(u) <= PAD_HALF ? { v: 0, by: null } : null;
  for (const it of items) {
    const d = ITEMS[it.kind];
    if (Math.abs(it.u - u) < (d.w + w * 0.6) / 2) {
      const top = it.v + d.h;
      if (!best || top > best.v) best = { v: top, by: it };
    }
  }
  return best;
}

/** settle an item that touched down at u: slide off items it is too far off-centre on; null = into the water */
export function settle(items: Placed[], u0: number, kind: ItemKind): { u: number; v: number } | null {
  const w = ITEMS[kind].w;
  let u = u0;
  for (let n = 0; n < 8; n++) {
    const s = supportAt(items, u, w);
    if (!s) return null;
    if (!s.by) return { u, v: s.v };
    const bw = ITEMS[s.by.kind].w;
    if (Math.abs(u - s.by.u) <= bw * SLIDE_SHARE && s.v + ITEMS[kind].h <= MAX_HEIGHT) return { u, v: s.v };
    u = s.by.u + (u >= s.by.u ? 1 : -1) * ((bw + w) / 2) * 0.85;
  }
  return null; // kept rolling: off the heap into the water
}

/** the item and everything resting on it (directly or higher up) */
export function withLoadOn(items: Placed[], base: Placed): Placed[] {
  const out = [base];
  for (let k = 0; k < out.length; k++) {
    const b = out[k];
    const top = b.v + ITEMS[b.kind].h;
    for (const it of items) {
      if (out.includes(it)) continue;
      if (Math.abs(it.v - top) < 1 && Math.abs(it.u - b.u) < (ITEMS[it.kind].w + ITEMS[b.kind].w) / 2) out.push(it);
    }
  }
  return out;
}

export type LoadEvent =
  | { kind: 'landed'; item: Placed }
  | { kind: 'splash'; x: number }
  | { kind: 'slid'; ids: number[]; side: 1 | -1 }
  | { kind: 'over'; reason: OverReason };

/** A tap: let the item on the hook go. */
export function drop(course: Course, s: LoadState): { state: LoadState; ok: boolean } {
  if (s.phase !== 'ready') return { state: s, ok: false };
  const th = swingAt(s.t);
  const w = swingSpeed(s.t);
  const p = hookPos(s.t);
  return {
    state: { ...s, phase: 'falling', drops: s.drops + 1, falling: { kind: course.seq[s.next], x: p.x, y: p.y, vx: trolleyV(s.t) + ROPE_R * w * Math.cos(th), vy: -ROPE_R * w * Math.sin(th) } },
    ok: true,
  };
}

function lose(s: LoadState, ev: LoadEvent[]): LoadState {
  const lives = s.lives - 1;
  if (lives <= 0) {
    ev.push({ kind: 'over', reason: 'lives' });
    return { ...s, lives: 0, phase: 'over', over: 'lives', falling: null };
  }
  return { ...s, lives };
}

function step(cfg: LoadConfig, course: Course, s0: LoadState, ev: LoadEvent[]): LoadState {
  const dt = STEP_MS / 1000;
  let s: LoadState = { ...s0, t: s0.t + STEP_MS };
  // pad: damped spring toward the tilt of its load
  const acc = WOBBLE_W * WOBBLE_W * (restTilt(s.items) - s.tilt) - 2 * WOBBLE_ZETA * WOBBLE_W * s.tiltV;
  const tiltV = s.tiltV + acc * dt;
  s = { ...s, tiltV, tilt: s.tilt + tiltV * dt };
  // tipping: the outermost item on the low side slides into the water
  if (Math.abs(s.tilt) >= TIP_DEG && s.t >= s.tipUntil && s.items.length) {
    const side = s.tilt > 0 ? 1 : -1;
    const base = s.items.reduce((a, b) => (b.u * side > a.u * side ? b : a));
    const off = withLoadOn(s.items, base);
    const ids = off.map((it) => it.id);
    ev.push({ kind: 'slid', ids, side });
    s = { ...s, items: s.items.filter((it) => !ids.includes(it.id)), slid: s.slid + ids.length, tiltV: s.tiltV * 0.3, tipUntil: s.t + TIP_COOLDOWN_MS };
    s = lose(s, ev);
    if (s.over) return s;
  }
  if (s.phase === 'reload' && s.t >= s.reloadAt) s = { ...s, phase: 'ready' };
  if (s.phase === 'falling' && s.falling) {
    const f = s.falling;
    const vx = f.vx + windAt(cfg, course, s.t) * dt;
    const vy = f.vy + GRAVITY * dt;
    const nf = { ...f, vx, vy, x: f.x + vx * dt, y: f.y + vy * dt };
    const d = ITEMS[f.kind];
    const pad = toPad(nf.x, nf.y + d.h / 2, s.tilt);
    const sup = supportAt(s.items, pad.u, d.w);
    if (sup && pad.v <= sup.v && f.y < WATER_Y) {
      const at = settle(s.items, pad.u, f.kind);
      if (!at) {
        ev.push({ kind: 'splash', x: nf.x });
        s = lose({ ...s, falling: null, missed: s.missed + 1, phase: 'reload', reloadAt: s.t + RELOAD_MS, next: s.next + 1 }, ev);
        return s;
      }
      const item: Placed = { id: s.next, kind: f.kind, u: at.u, v: at.v };
      ev.push({ kind: 'landed', item });
      const items = [...s.items, item];
      s = { ...s, items, falling: null, placed: s.placed + 1, tiltV: s.tiltV + d.m * at.u * IMPACT, phase: 'reload', reloadAt: s.t + RELOAD_MS, next: s.next + 1 };
      if (items.length >= cfg.target) {
        ev.push({ kind: 'over', reason: 'cleared' });
        return { ...s, phase: 'over', over: 'cleared' };
      }
      return s;
    }
    if (nf.y > WATER_Y + 30) {
      ev.push({ kind: 'splash', x: nf.x });
      return lose({ ...s, falling: null, missed: s.missed + 1, phase: 'reload', reloadAt: s.t + RELOAD_MS, next: s.next + 1 }, ev);
    }
    s = { ...s, falling: nf };
  }
  return s;
}

/** Advance by dtMs in fixed steps; the remainder is carried to the next call. */
export function advance(cfg: LoadConfig, course: Course, s0: LoadState, carryMs: number, dtMs: number) {
  let s = s0;
  let acc = carryMs + Math.max(0, dtMs);
  const events: LoadEvent[] = [];
  while (acc >= STEP_MS && s.phase !== 'over') {
    s = step(cfg, course, s, events);
    acc -= STEP_MS;
  }
  return { state: s, carryMs: s.phase === 'over' ? 0 : acc, events };
}

/**
 * Where the item on the hook would end up if it were let go now (the wind as it blows now): the item's centre in pad
 * coordinates, or `water` with the world x where it would fall in. Used for the landing shadow and by tests.
 */
export function predictLanding(cfg: LoadConfig, course: Course, s: LoadState): { water: false; u: number; v: number } | { water: true; x: number } | null {
  const d = drop(course, s);
  if (!d.ok) return null;
  let x = d.state;
  const ev: LoadEvent[] = [];
  for (let n = 0; n < 240 && x.phase === 'falling'; n++) x = step(cfg, course, x, ev);
  for (const e of ev) {
    if (e.kind === 'landed') return { water: false, u: e.item.u, v: e.item.v };
    if (e.kind === 'splash') return { water: true, x: e.x };
  }
  return null;
}

/** balance for the meter: −1 (tipping left) … 0 level … 1 (tipping right) */
export const balanceOf = (s: Pick<LoadState, 'tilt'>) => Math.max(-1, Math.min(1, s.tilt / TIP_DEG));
export type BalanceWord = 'level' | 'left_little' | 'left_lot' | 'right_little' | 'right_lot';
export function balanceWord(b: number): BalanceWord {
  if (Math.abs(b) < 0.12) return 'level';
  if (b < 0) return b < -0.55 ? 'left_lot' : 'left_little';
  return b > 0.55 ? 'right_lot' : 'right_little';
}

export function resultOf(cfg: LoadConfig, s: LoadState, durationMs: number, timeUp: boolean, events: RawResult['events']): RawResult {
  return {
    rawScore: s.items.length,
    durationMs: Math.round(durationMs),
    livesLeft: Math.max(0, s.lives),
    events,
    extra: { target_items: cfg.target, on_pad: s.items.length, placed: s.placed, missed: s.missed, slid: s.slid, drops: s.drops, lives: cfg.lives, time_up: timeUp ? 1 : 0 },
  };
}

/** design screenshot: 7 on the pad, 3 of 3 lives, 0:39, a pot on the hook, balance a little to the right (58 %) */
export const DESIGN = { score: 7, lives: 3, clock: 39, needle: 0.58 };
