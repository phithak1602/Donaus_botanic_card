// Station 9 · ผึ้งผสมเกสร: pure rules (no DOM). A side-scrolling flight: holding the screen lifts the bee,
// letting go lets it sink. Gates of a hanging branch (top) and fern fronds (bottom) scroll in from the right;
// each gate's gap holds one orchid. Touching an orchid pollinates it (+1); touching a branch or fern costs
// one life and gives a short grace period (the game does not end on a hit). The game ends when the target
// number of flowers is reached, when the lives run out, or when the clock (owned by the renderer) runs out.
//
// World units are CSS pixels of the playfield on the design phone (390×844 → playfield 364×674 inside its
// border); the renderer scales the world to the real playfield height. The simulation runs in fixed steps
// (FIXED_DT), so a seed + the same press/release sequence always gives the same result.
import type { DifficultyParams } from '@bcq/shared';
import { num, rng } from '../_shared/rng';

export const FIXED_DT = 1 / 60;
export const WORLD_W = 364;
export const WORLD_H = 674;

export interface Config {
  W: number;
  H: number;
  /** bee centre x (fixed on screen) and hit radius */
  beeX: number;
  beeR: number;
  /** scroll speed (px/s) */
  speed: number;
  /** vertical size of the opening between branch and fern */
  gap: number;
  /** course distance between two gates */
  spacing: number;
  /** course x of the first gate */
  firstGateX: number;
  /** most the gap centre may move from one gate to the next */
  maxDelta: number;
  /** obstacles never leave less than this much branch/fern on screen */
  margin: number;
  /** half width of a gate's hit box */
  halfW: number;
  /** orchid catch radius */
  flowerR: number;
  /** vines sway: amplitude (px) and period (s); amp 0 = still */
  swayAmp: number;
  swayPeriod: number;
  gravity: number;
  lift: number;
  /** upward speed given at the moment of a press, so a short tap still hops */
  kick: number;
  maxFall: number;
  maxRise: number;
  /** grace time after a hit (s) */
  graceS: number;
  lives: number;
  target: number;
}

/** Speed labels in settings.difficulty.pollinator → scroll speed (px/s). A number in settings is used as is. */
export const SPEEDS: Record<string, number> = { slow: 105, normal: 135, fast: 165 };

/** Build the simulation constants for one mode's params (settings.difficulty.pollinator.<mode>). */
export function configFor(params: DifficultyParams): Config {
  const sp = params.speed;
  const speed = typeof sp === 'number' && sp > 0 ? sp : SPEEDS[String(sp ?? 'normal')] ?? SPEEDS.normal;
  // faster = slightly narrower openings and bigger jumps between gates
  const k = Math.min(1, Math.max(0, (speed - SPEEDS.slow) / (SPEEDS.fast - SPEEDS.slow)));
  const moving = params.moving_vines === true;
  return {
    W: WORLD_W,
    H: WORLD_H,
    beeX: 126,
    beeR: 20,
    speed,
    gap: Math.round(240 - 40 * k),
    spacing: Math.round(270 - 15 * k),
    firstGateX: WORLD_W + 60,
    maxDelta: Math.round(170 + 30 * k),
    margin: 70,
    halfW: 30,
    flowerR: 22,
    swayAmp: moving ? 40 : 0,
    swayPeriod: 2.6,
    gravity: 900,
    lift: 1000,
    kick: 180,
    maxFall: 420,
    maxRise: 360,
    graceS: 1.2,
    lives: Math.max(1, Math.round(num(params.lives, 3))),
    target: Math.max(1, Math.round(num(params.flowers, 10))),
  };
}

export interface Gate {
  i: number;
  /** course x of the gate centre */
  x: number;
  /** gap centre when still */
  baseY: number;
  /** sway phase (rad) */
  phase: number;
  /** orchid offset from the gap centre */
  orchidDy: number;
}

/** Lazily generated, seeded course: gate i is always the same for a seed. */
export class Course {
  private gates: Gate[] = [];
  private r: () => number;
  constructor(
    private cfg: Config,
    seed: number,
  ) {
    this.r = rng(seed);
  }
  gate(i: number): Gate {
    const c = this.cfg;
    const lo = c.margin + c.gap / 2 + c.swayAmp;
    const hi = c.H - c.margin - c.gap / 2 - c.swayAmp;
    while (this.gates.length <= i) {
      const k = this.gates.length;
      const prev = k > 0 ? this.gates[k - 1].baseY : (lo + hi) / 2;
      const a = Math.max(lo, prev - c.maxDelta), b = Math.min(hi, prev + c.maxDelta);
      const baseY = a + this.r() * (b - a);
      const phase = this.r() * Math.PI * 2;
      const room = c.gap / 2 - 45;
      const orchidDy = (this.r() * 2 - 1) * room;
      this.gates.push({ i: k, x: c.firstGateX + k * c.spacing, baseY, phase, orchidDy });
    }
    return this.gates[i];
  }
}

/** Gap centre of a gate at simulation time t (moves only when vines sway). */
export function gapCenter(cfg: Config, g: Gate, t: number): number {
  if (!cfg.swayAmp) return g.baseY;
  return g.baseY + cfg.swayAmp * Math.sin((2 * Math.PI * t) / cfg.swayPeriod + g.phase);
}

export const orchidPos = (cfg: Config, g: Gate, t: number, dist: number) => ({
  x: g.x - dist,
  y: gapCenter(cfg, g, t) + g.orchidDy,
});

export type Outcome = 'won' | 'lost' | null;
export type SimEvent =
  | { kind: 'flower'; gate: number; x: number; y: number }
  | { kind: 'hit'; gate: number; x: number; y: number }
  | { kind: 'miss'; gate: number };

export interface State {
  /** simulation time (s) */
  t: number;
  /** distance scrolled */
  dist: number;
  /** bee centre y and vertical speed (down = +) */
  y: number;
  vy: number;
  holding: boolean;
  lives: number;
  flowers: number;
  hits: number;
  missed: number;
  /** simulation time until which hits are ignored */
  graceUntil: number;
  /** first gate the bee has not fully passed yet */
  next: number;
  /** gates whose orchid was pollinated */
  collected: number[];
  presses: number;
  over: Outcome;
}

export function initState(cfg: Config): State {
  return {
    t: 0,
    dist: 0,
    y: cfg.H / 2,
    vy: 0,
    holding: false,
    lives: cfg.lives,
    flowers: 0,
    hits: 0,
    missed: 0,
    graceUntil: 0,
    next: 0,
    collected: [],
    presses: 0,
    over: null,
  };
}

/** Finger/mouse/key down: start lifting (with a small hop). Ignored once the game is over. */
export function press(cfg: Config, s: State): State {
  if (s.over || s.holding) return s;
  return { ...s, holding: true, vy: Math.min(s.vy, -cfg.kick), presses: s.presses + 1 };
}

export function release(s: State): State {
  return s.holding ? { ...s, holding: false } : s;
}

/** Does a circle overlap an axis-aligned rectangle? */
export function circleRect(cx: number, cy: number, r: number, x0: number, y0: number, x1: number, y1: number): boolean {
  const nx = Math.max(x0, Math.min(cx, x1));
  const ny = Math.max(y0, Math.min(cy, y1));
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

/** Is the bee at (beeX, y) touching gate g's branch or fern at time t (gate at screen x gx)? */
export function hitsGate(cfg: Config, g: Gate, t: number, dist: number, y: number): boolean {
  const gx = g.x - dist;
  const c = gapCenter(cfg, g, t);
  const top = c - cfg.gap / 2, bottom = c + cfg.gap / 2;
  return (
    circleRect(cfg.beeX, y, cfg.beeR, gx - cfg.halfW, -1000, gx + cfg.halfW, top) ||
    circleRect(cfg.beeX, y, cfg.beeR, gx - cfg.halfW, bottom, gx + cfg.halfW, cfg.H + 1000)
  );
}

/** Advance one fixed step. Returns the new state and what happened during the step. */
export function step(cfg: Config, course: Course, s0: State): { state: State; events: SimEvent[] } {
  if (s0.over) return { state: s0, events: [] };
  const dt = FIXED_DT;
  const s: State = { ...s0, collected: s0.collected };
  const events: SimEvent[] = [];
  const acc = s.holding ? -cfg.lift : cfg.gravity;
  s.vy = Math.max(-cfg.maxRise, Math.min(cfg.maxFall, s.vy + acc * dt));
  s.y += s.vy * dt;
  // the greenhouse roof and floor stop the bee (no damage: only branches and ferns hurt)
  const minY = cfg.beeR, maxY = cfg.H - cfg.beeR;
  if (s.y < minY) {
    s.y = minY;
    if (s.vy < 0) s.vy = 0;
  } else if (s.y > maxY) {
    s.y = maxY;
    if (s.vy > 0) s.vy = 0;
  }
  s.t += dt;
  s.dist += cfg.speed * dt;

  // gates near the bee: the current one and the one after it
  for (let i = s.next; i <= s.next + 1; i++) {
    const g = course.gate(i);
    const gx = g.x - s.dist;
    if (gx - cfg.halfW > cfg.beeX + cfg.beeR + cfg.flowerR + 40) break;
    if (!s.collected.includes(i)) {
      const o = orchidPos(cfg, g, s.t, s.dist);
      const dx = o.x - cfg.beeX, dy = o.y - s.y;
      if (dx * dx + dy * dy < (cfg.flowerR + cfg.beeR) ** 2) {
        s.collected = [...s.collected, i];
        s.flowers += 1;
        events.push({ kind: 'flower', gate: i, x: o.x, y: o.y });
        if (s.flowers >= cfg.target) {
          s.over = 'won';
          return { state: s, events };
        }
      }
    }
    if (s.t >= s.graceUntil && hitsGate(cfg, g, s.t, s.dist, s.y)) {
      s.lives -= 1;
      s.hits += 1;
      s.graceUntil = s.t + cfg.graceS;
      events.push({ kind: 'hit', gate: i, x: cfg.beeX, y: s.y });
      if (s.lives <= 0) {
        s.lives = 0;
        s.over = 'lost';
        return { state: s, events };
      }
    }
  }
  // the bee has left gate `next` behind (orchid included)
  const g = course.gate(s.next);
  if (g.x - s.dist + cfg.halfW + cfg.flowerR < cfg.beeX - cfg.beeR) {
    if (!s.collected.includes(s.next)) {
      s.missed += 1;
      events.push({ kind: 'miss', gate: s.next });
    }
    s.next += 1;
    // keep the list short: only gates still on screen matter
    s.collected = s.collected.filter((k) => k >= s.next - 2);
  }
  return { state: s, events };
}

/** Advance by real time `ms` in fixed steps (at most maxSteps, so a stalled tab slows the game instead of jumping). */
export function advance(
  cfg: Config,
  course: Course,
  s: State,
  carryMs: number,
  ms: number,
  maxSteps = 8,
): { state: State; events: SimEvent[]; carryMs: number } {
  let acc = carryMs + ms;
  const stepMs = FIXED_DT * 1000;
  const events: SimEvent[] = [];
  let n = 0;
  while (acc >= stepMs && n < maxSteps && !s.over) {
    const r = step(cfg, course, s);
    s = r.state;
    events.push(...r.events);
    acc -= stepMs;
    n++;
  }
  if (n >= maxSteps) acc = 0;
  return { state: s, events, carryMs: s.over ? 0 : acc };
}

/** Gates whose screen x is within [xMin, xMax] (for drawing). */
export function visibleGates(course: Course, s: State, xMin: number, xMax: number): Gate[] {
  const out: Gate[] = [];
  for (let i = Math.max(0, s.next - 2); i < s.next + 12; i++) {
    const g = course.gate(i);
    const gx = g.x - s.dist;
    if (gx > xMax) break;
    if (gx >= xMin) out.push(g);
  }
  return out;
}

/**
 * A good player: inside a gate it stays within the opening (reaching for the orchid), between gates it heads
 * for the next orchid that is still there. Holds while the bee would otherwise sink below its target.
 * Used by the logic tests (fairness: every course can be finished) — the Game Lab e2e drives real pointer events.
 */
export function autopilot(cfg: Config, course: Course, s: State, lookAheadS = 0.2): boolean {
  const aim = (i: number) => {
    const g = course.gate(i);
    return s.collected.includes(i) ? gapCenter(cfg, g, s.t) : orchidPos(cfg, g, s.t, s.dist).y;
  };
  let target = cfg.H / 2;
  for (let i = s.next; i < s.next + 3; i++) {
    const g = course.gate(i);
    const gx = g.x - s.dist;
    const reach = cfg.halfW + cfg.beeR + 6;
    if (gx + reach < cfg.beeX) continue; // already behind the bee
    if (gx - reach <= cfg.beeX) {
      // inside the gate: keep clear of branch and fern, lean towards the orchid or the next gate
      const c = gapCenter(cfg, g, s.t + lookAheadS / 2);
      const pad = cfg.beeR + 14;
      const want = s.collected.includes(i) ? aim(i + 1) : aim(i);
      target = Math.max(c - cfg.gap / 2 + pad, Math.min(c + cfg.gap / 2 - pad, want));
    } else target = aim(i);
    break;
  }
  // compare where the bee would be after a short while if it holds or lets go (a press also hops)
  const after = (hold: boolean) => {
    let y = s.y, vy = hold && !s.holding ? Math.min(s.vy, -cfg.kick) : s.vy;
    for (let t = 0; t < lookAheadS; t += FIXED_DT) {
      vy = Math.max(-cfg.maxRise, Math.min(cfg.maxFall, vy + (hold ? -cfg.lift : cfg.gravity) * FIXED_DT));
      y += vy * FIXED_DT;
    }
    return Math.abs(y - target) + Math.abs(vy) * 0.08;
  };
  return after(true) < after(false);
}

/** The state shown in the design screenshot (GamePollinator: 4/10 flowers, 2 of 3 lives, 0:38). */
export const DESIGN = {
  flowers: 4,
  lives: 2,
  clock: 38,
  /** orchid boxes (64×64, top-left) and their ping delays */
  orchids: [
    { x: 150, y: 120, delay: 0 },
    { x: 270, y: 250, delay: 0.4 },
    { x: 250, y: 420, delay: 0.8 },
  ],
  /** bee box (72×60, top-left) */
  bee: { x: 90, y: 380 },
  plusOne: { x: 200, y: 220 },
  pollen: [0, 1, 2, 3, 4, 5].map((i) => ({ x: 170 + i * 18, y: 170 + (i % 3) * 30, dur: 1.8 + (i % 3) * 0.5, delay: i * 0.3 })),
} as const;
