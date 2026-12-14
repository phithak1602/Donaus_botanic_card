// Station 1 · ตีแมลงลงหม้อ: pure rules (no DOM). Insects fly across the greenhouse; tapping an ant or a fly knocks
// it into the pitcher (points × combo). Tapping a bee or a butterfly costs points and cuts the combo. In hard mode
// the pitcher lid closes in a rhythm: a bug knocked in while the mouth is covered bounces off and does not count.
// Insects get faster over the game (docs/05). Everything is a function of (params, seed, field size, time).
import { num, rng } from '../_shared/rng';
import type { DifficultyParams } from '@bcq/shared';

export type BugKind = 'ant' | 'fly' | 'bee' | 'bfly_blue' | 'bfly_yellow';
export const GOOD: readonly BugKind[] = ['ant', 'fly'];
export const isGood = (k: BugKind) => k === 'ant' || k === 'fly';

/** sprite size (px) and tap radius around the sprite centre (≥ 44 px target, docs/09) */
export const SPRITE = 64;
export const HIT_RADIUS = 40;
/** time a knocked bug takes to fall into the pot (ms) */
export const FALL_MS = 650;

export interface Field {
  w: number;
  h: number;
}

/** Game tuning derived from settings.difficulty.pitcher.<mode>. Words in the settings (slow/normal/fast, some/many)
 *  map to numbers here; any number can be overridden from settings with the keys below. */
export interface Tuning {
  seconds: number;
  /** px/s at the start; grows to speed × (1 + speed_ramp) by the end */
  speed: number;
  speedRamp: number;
  /** ms between spawns at the start; shrinks to spawnMs × (1 − spawn_ramp) by the end */
  spawnMs: number;
  spawnRamp: number;
  /** share of spawns that are bees / butterflies (0..1) */
  badRatio: number;
  lid: boolean;
  lidOpenMs: number;
  lidClosedMs: number;
  pointsPerBug: number;
  /** combo multiplier goes up by 1 every comboEvery good hits in a row, up to comboMax */
  comboEvery: number;
  comboMax: number;
  badPenalty: number;
}

const SPEED: Record<string, number> = { slow: 70, normal: 95, fast: 125 };
const SPAWN: Record<string, number> = { slow: 1650, normal: 1060, fast: 850 };
const BAD: Record<string, number> = { none: 0, some: 0.2, many: 0.35 };

export function tuning(params: DifficultyParams): Tuning {
  const sp = typeof params.bug_speed === 'string' && params.bug_speed in SPEED ? params.bug_speed : 'normal';
  const bees = params.bees;
  const badRatio =
    typeof bees === 'number' ? Math.min(1, Math.max(0, bees)) : typeof bees === 'string' && bees in BAD ? BAD[bees] : 0;
  return {
    seconds: num(params.seconds, 60),
    speed: num(params.speed_px_s, num(params.bug_speed, SPEED[sp])),
    speedRamp: num(params.speed_ramp, 0.6),
    spawnMs: num(params.spawn_ms, SPAWN[sp]),
    spawnRamp: num(params.spawn_ramp, 0.25),
    badRatio: num(params.bad_ratio, badRatio),
    lid: params.lid === true,
    lidOpenMs: num(params.lid_open_ms, 2600),
    lidClosedMs: num(params.lid_closed_ms, 1400),
    pointsPerBug: num(params.points_per_bug, 10),
    comboEvery: Math.max(1, num(params.combo_every, 3)),
    comboMax: Math.max(1, num(params.combo_max, 5)),
    badPenalty: num(params.bad_penalty, 50),
  };
}

export interface Bug {
  id: number;
  kind: BugKind;
  /** ms from game start */
  spawnAt: number;
  /** +1 = enters on the left and flies right, −1 = the other way */
  dir: 1 | -1;
  /** centre line of the flight (y of the sprite's top edge) */
  y0: number;
  amp: number;
  /** wobble frequency (Hz) and phase */
  freq: number;
  phase: number;
  speed: number;
  /** ms the bug needs to cross the field */
  life: number;
}

/** Vertical band the insects fly in: above the pot (the pot + "หม้อเปิด!" badge take ~300 px at the bottom). */
export function flightBand(f: Field) {
  const top = 24;
  const bottom = Math.max(top + 80, f.h - 300 - SPRITE / 2);
  return { top, bottom };
}

/** Every bug of one game, in spawn order. Same params + seed + field = same game. */
export function makeSchedule(params: DifficultyParams, seed: number, f: Field): Bug[] {
  const tu = tuning(params);
  const r = rng(seed);
  const total = tu.seconds * 1000;
  const band = flightBand(f);
  const bugs: Bug[] = [];
  let t = 300;
  let lastBad = false;
  for (let id = 0; t < total; id++) {
    const p = t / total;
    // never two no-hit insects in a row (a good bug is always coming); q keeps the overall share at badRatio
    const q = tu.badRatio >= 0.5 ? 1 : tu.badRatio / (1 - tu.badRatio);
    const bad: boolean = !lastBad && r() < q;
    lastBad = bad;
    const kind: BugKind = bad ? (r() < 0.6 ? 'bee' : r() < 0.5 ? 'bfly_blue' : 'bfly_yellow') : r() < 0.55 ? 'fly' : 'ant';
    const amp = 14 + r() * 36;
    const lo = band.top + amp;
    const hi = Math.max(lo, band.bottom - amp);
    const speed = tu.speed * (1 + tu.speedRamp * p) * (0.85 + r() * 0.3);
    bugs.push({
      id,
      kind,
      spawnAt: Math.round(t),
      dir: r() < 0.5 ? 1 : -1,
      y0: lo + r() * (hi - lo),
      amp,
      freq: 0.4 + r() * 0.6,
      phase: r() * Math.PI * 2,
      speed,
      life: Math.round(((f.w + SPRITE) / speed) * 1000),
    });
    t += tu.spawnMs * (1 - tu.spawnRamp * p) * (0.75 + r() * 0.5);
  }
  return bugs;
}

export interface Pos {
  x: number;
  y: number;
}

/** Top-left of the bug sprite at game time t (ms), or null when it is not on screen. */
export function bugPos(b: Bug, t: number, f: Field): Pos | null {
  const dt = t - b.spawnAt;
  if (dt < 0 || dt > b.life) return null;
  const s = dt / 1000;
  const run = b.speed * s;
  const x = b.dir === 1 ? -SPRITE + run : f.w - run;
  const y = b.y0 + b.amp * Math.sin(2 * Math.PI * b.freq * s + b.phase);
  return { x, y };
}

/** The bug under a tap (closest centre within HIT_RADIUS), ignoring bugs already knocked. */
export function hitTest(bugs: readonly Bug[], t: number, f: Field, x: number, y: number, gone: ReadonlySet<number> = new Set()): Bug | null {
  let best: Bug | null = null;
  let bestD = HIT_RADIUS * HIT_RADIUS;
  for (const b of bugs) {
    if (b.spawnAt > t) break;
    if (gone.has(b.id)) continue;
    const p = bugPos(b, t, f);
    if (!p) continue;
    const dx = p.x + SPRITE / 2 - x;
    const dy = p.y + SPRITE / 2 - y;
    const d = dx * dx + dy * dy;
    if (d <= bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** Hard mode: open for lidOpenMs, closed for lidClosedMs, repeating (starts open). Always open otherwise. */
export function lidOpen(tu: Pick<Tuning, 'lid' | 'lidOpenMs' | 'lidClosedMs'>, t: number): boolean {
  if (!tu.lid) return true;
  return t % (tu.lidOpenMs + tu.lidClosedMs) < tu.lidOpenMs;
}

/** Combo multiplier for the n-th good hit in a row (n ≥ 1). */
export function multiplier(tu: Pick<Tuning, 'comboEvery' | 'comboMax'>, n: number): number {
  if (n <= 0) return 1;
  return Math.min(tu.comboMax, 1 + Math.floor((n - 1) / tu.comboEvery));
}

export interface Score {
  score: number;
  /** good hits in a row */
  streak: number;
  /** good hits that went into the pot */
  hits: number;
  /** bees / butterflies hit */
  bad: number;
  /** good bugs knocked while the lid was closed (not counted) */
  blocked: number;
  maxCombo: number;
}
export const START: Score = { score: 0, streak: 0, hits: 0, bad: 0, blocked: 0, maxCombo: 1 };

export type Outcome = 'good' | 'bad' | 'blocked';

/** Apply one tap on a bug. delta = points won (> 0) or lost (< 0). */
export function applyHit(s: Score, kind: BugKind, open: boolean, tu: Tuning): { s: Score; delta: number; outcome: Outcome } {
  if (!isGood(kind)) {
    const score = Math.max(0, s.score - tu.badPenalty);
    return { s: { ...s, score, streak: 0, bad: s.bad + 1 }, delta: score - s.score, outcome: 'bad' };
  }
  if (!open) return { s: { ...s, blocked: s.blocked + 1 }, delta: 0, outcome: 'blocked' };
  const streak = s.streak + 1;
  const m = multiplier(tu, streak);
  const delta = tu.pointsPerBug * m;
  return { s: { ...s, score: s.score + delta, streak, hits: s.hits + 1, maxCombo: Math.max(s.maxCombo, m) }, delta, outcome: 'good' };
}

/** Pot mouth (centre) in field coordinates: the pot image is 220×250 at the bottom centre (bottom 8 px), the mouth
 *  of pitcher.webp sits 26 px right of centre and 72 px below the image top. */
export function mouth(f: Field): Pos {
  return { x: f.w / 2 + 26, y: f.h - 8 - 250 + 72 };
}

/** Position (sprite top-left) of a knocked bug k ms after the tap: an arc from where it was hit into the mouth.
 *  blocked = bounces off the closed lid and drops beside the pot. */
export function fallPos(from: Pos, f: Field, k: number, blocked = false): { x: number; y: number; scale: number; opacity: number } {
  const m = mouth(f);
  const to = { x: m.x - SPRITE / 2, y: m.y - SPRITE / 2 };
  const p = Math.min(1, Math.max(0, k / FALL_MS));
  if (blocked && p > 0.6) {
    const q = (p - 0.6) / 0.4;
    return { x: to.x + q * 90 * (from.x < to.x ? -1 : 1), y: to.y - 40 * Math.sin(Math.PI * q) + q * 60, scale: 0.7, opacity: 1 - q };
  }
  const e = blocked ? p / 0.6 : p;
  const lift = 60 * Math.sin(Math.PI * Math.min(1, e));
  return {
    x: from.x + (to.x - from.x) * Math.min(1, e),
    y: from.y + (to.y - from.y) * Math.min(1, e) * Math.min(1, e) - lift * (1 - Math.min(1, e)),
    scale: blocked ? 0.7 + 0.3 * (1 - Math.min(1, e)) : 1 - 0.55 * p,
    opacity: blocked ? 1 : p > 0.85 ? (1 - p) / 0.15 : 1,
  };
}

/** Design screenshot (G1Pitcher.dc.html): the six bugs with their SMIL paths, score 1,880, 0:24 left, combo x4. */
export const DESIGN = {
  score: 1880,
  left: 24,
  combo: 4,
  bugs: [
    { x: 40, y: 90, kind: 'fly', path: '0 0;40 -20;80 10;30 30;0 0', dur: '2.2s', danger: false },
    { x: 250, y: 70, kind: 'fly', path: '0 0;-50 30;-20 70;10 20;0 0', dur: '2.6s', danger: false },
    { x: 280, y: 300, kind: 'ant', path: '0 0;-30 -30;-60 0;-20 20;0 0', dur: '3s', danger: false },
    { x: 30, y: 330, kind: 'fly', path: '0 0;30 -40;70 -10;20 10;0 0', dur: '2.4s', danger: false },
    { x: 110, y: 60, kind: 'bee', path: '0 0;30 20;60 0;30 -15;0 0', dur: '2s', danger: true },
    { x: 260, y: 430, kind: 'fly', path: '0 0;-40 -20;-70 20;-20 30;0 0', dur: '2.8s', danger: false },
  ] as { x: number; y: number; kind: BugKind; path: string; dur: string; danger: boolean }[],
  /** hit effect: sparkle + ping at (154,170), "+40" at (190,140) */
  sparkle: { x: 154, y: 170 },
  plus: { x: 190, y: 140, delta: 40 },
};
