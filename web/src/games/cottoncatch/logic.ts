import { num, rng } from '../_shared/rng';
import type { DifficultyParams } from '@bcq/shared';

export type ItemKind = 'puff' | 'worm' | 'green';
export type EventKind = 'double' | 'swarm' | 'burst' | 'wind' | 'big';

export const SPRITE = 56;
export const BASKET_W = 112;
export const BASKET_H = 105;
export const BASKET_BOTTOM = 10;
export const EVENT_WARN_MS = 1500;
const FIRST_EVENT_MS = 8000;
const LAST_EVENT_GAP_MS = 5000;
const EVENT_GAP_MS = 3000;

export interface Field {
  w: number;
  h: number;
}

export interface EventTuning {
  every: number;
  pool: EventKind[];
  duration: Record<EventKind, number>;
}

export interface Tuning {
  seconds: number;
  speed: number;
  speedRamp: number;
  spawnMs: number;
  spawnRamp: number;
  wormRatio: number;
  greenRatio: number;
  lives: number;
  points: number;
  comboEvery: number;
  comboMax: number;
  swarmPenalty: number;
  swarmBonus: number;
  bigScale: number;
  events: EventTuning;
}

const SPEED: Record<string, number> = { slow: 150, normal: 185, fast: 225 };
const SPAWN: Record<string, number> = { slow: 900, normal: 760, fast: 640 };
const WORMS: Record<string, number> = { few: 0.1, some: 0.17, many: 0.25 };
const GREENS: Record<string, number> = { few: 0.06, some: 0.12, many: 0.16 };
const EVENTS: Record<string, { every: number; pool: EventKind[] }> = {
  none: { every: 0, pool: [] },
  some: { every: 13000, pool: ['double', 'burst', 'big', 'wind', 'swarm'] },
  many: { every: 9000, pool: ['swarm', 'wind', 'double', 'swarm', 'burst', 'big', 'wind'] },
};

const word = (v: unknown, table: Record<string, unknown>, d: string) => (typeof v === 'string' && v in table ? v : d);

export function tuning(params: DifficultyParams): Tuning {
  const sp = word(params.fall_speed, SPEED, 'normal');
  const ev = EVENTS[word(params.events, EVENTS, 'some')];
  return {
    seconds: num(params.seconds, 60),
    speed: num(params.speed_px_s, SPEED[sp]),
    speedRamp: num(params.speed_ramp, 0.45),
    spawnMs: num(params.spawn_ms, SPAWN[sp]),
    spawnRamp: num(params.spawn_ramp, 0.3),
    wormRatio: num(params.worm_ratio, WORMS[word(params.worms, WORMS, 'some')]),
    greenRatio: num(params.green_ratio, GREENS[word(params.green, GREENS, 'some')]),
    lives: Math.max(1, num(params.lives, 3)),
    points: num(params.points_per_puff, 10),
    comboEvery: Math.max(1, num(params.combo_every, 3)),
    comboMax: Math.max(1, num(params.combo_max, 5)),
    swarmPenalty: num(params.swarm_penalty, 30),
    swarmBonus: num(params.swarm_bonus, 50),
    bigScale: num(params.big_scale, 1.5),
    events: {
      every: num(params.event_every_ms, ev.every),
      pool: ev.pool,
      duration: {
        double: num(params.double_ms, 5000),
        swarm: num(params.swarm_ms, 5000),
        burst: num(params.burst_ms, 4000),
        wind: num(params.wind_ms, 5000),
        big: num(params.big_ms, 5000),
      },
    },
  };
}

export interface GameEvent {
  kind: EventKind;
  at: number;
  until: number;
  dir: 1 | -1;
}

export interface Item {
  id: number;
  kind: ItemKind;
  spawnAt: number;
  x0: number;
  speed: number;
  sway: number;
  freq: number;
  phase: number;
  drift: number;
}

export const activeEvent = (events: readonly GameEvent[], t: number): GameEvent | null =>
  events.find((e) => t >= e.at && t < e.until) ?? null;

export const upcomingEvent = (events: readonly GameEvent[], t: number, warnMs = EVENT_WARN_MS): GameEvent | null =>
  events.find((e) => t >= e.at - warnMs && t < e.at) ?? null;

function makeEvents(tu: Tuning, r: () => number): GameEvent[] {
  const { every, pool, duration } = tu.events;
  if (!every || !pool.length) return [];
  const end = tu.seconds * 1000 - LAST_EVENT_GAP_MS;
  const out: GameEvent[] = [];
  let t = FIRST_EVENT_MS + r() * 2000;
  let last: EventKind | null = null;
  for (;;) {
    const choices = pool.filter((k) => k !== last);
    const kind = choices[Math.floor(r() * choices.length)];
    const until = t + duration[kind];
    if (until > end) break;
    out.push({ kind, at: Math.round(t), until: Math.round(until), dir: r() < 0.5 ? 1 : -1 });
    last = kind;
    t = Math.max(until + EVENT_GAP_MS, t + every * (0.8 + r() * 0.4));
  }
  return out;
}

export function makeSchedule(params: DifficultyParams, seed: number, f: Field): { items: Item[]; events: GameEvent[] } {
  const tu = tuning(params);
  const r = rng(seed);
  const events = makeEvents(tu, r);
  const total = tu.seconds * 1000;
  const items: Item[] = [];
  let t = 400;
  for (let id = 0; t < total; id++) {
    const p = t / total;
    const ev = activeEvent(events, t);
    const roll = r();
    const kind: ItemKind =
      ev?.kind === 'swarm'
        ? 'worm'
        : ev?.kind === 'burst'
          ? 'puff'
          : roll < tu.wormRatio
            ? 'worm'
            : roll < tu.wormRatio + tu.greenRatio
              ? 'green'
              : 'puff';
    const windy = ev?.kind === 'wind';
    const baseSway = kind === 'puff' ? 16 + r() * 18 : kind === 'worm' ? 6 : 8;
    items.push({
      id,
      kind,
      spawnAt: Math.round(t),
      x0: SPRITE + r() * Math.max(1, f.w - SPRITE * 2),
      speed: tu.speed * (1 + tu.speedRamp * p) * (0.9 + r() * 0.2) * (ev?.kind === 'swarm' ? 1.1 : 1),
      sway: baseSway * (windy ? 1.6 : 1),
      freq: 0.5 + r() * 0.4,
      phase: r() * Math.PI * 2,
      drift: windy && ev ? ev.dir * (55 + r() * 30) : 0,
    });
    const gap = tu.spawnMs * (1 - tu.spawnRamp * p) * (0.75 + r() * 0.5);
    t += ev?.kind === 'burst' ? gap * 0.33 : ev?.kind === 'swarm' ? gap * 0.45 : gap;
  }
  return { items, events };
}

export interface Pos {
  x: number;
  y: number;
}

export const catchY = (f: Field) => f.h - BASKET_BOTTOM - BASKET_H + 24;

export function itemPos(it: Item, t: number, f: Field): Pos | null {
  const dt = t - it.spawnAt;
  if (dt < 0) return null;
  const s = dt / 1000;
  const x = it.x0 + it.drift * s + it.sway * Math.sin(2 * Math.PI * it.freq * s + it.phase);
  return { x: Math.min(f.w - SPRITE / 2, Math.max(SPRITE / 2, x)), y: -SPRITE / 2 + it.speed * s };
}

export const crossAt = (it: Item, f: Field) => it.spawnAt + ((catchY(f) + SPRITE / 2) / it.speed) * 1000;

export const basketWidth = (events: readonly GameEvent[], t: number, scale = 1.5) =>
  activeEvent(events, t)?.kind === 'big' ? BASKET_W * scale : BASKET_W;

export const isCaught = (itemX: number, basketX: number, width: number) => Math.abs(itemX - basketX) <= width / 2;

export function multiplier(tu: Pick<Tuning, 'comboEvery' | 'comboMax'>, n: number): number {
  if (n <= 0) return 1;
  return Math.min(tu.comboMax, 1 + Math.floor((n - 1) / tu.comboEvery));
}

export interface Score {
  score: number;
  streak: number;
  lives: number;
  caught: number;
  missed: number;
  worms: number;
  greens: number;
  maxCombo: number;
  swarmHits: number;
  dodged: number;
}

export const start = (tu: Pick<Tuning, 'lives'>): Score => ({
  score: 0,
  streak: 0,
  lives: tu.lives,
  caught: 0,
  missed: 0,
  worms: 0,
  greens: 0,
  maxCombo: 1,
  swarmHits: 0,
  dodged: 0,
});

export type Outcome = 'good' | 'worm' | 'swarm' | 'green';

export function applyCatch(
  s: Score,
  kind: ItemKind,
  ev: EventKind | null,
  tu: Tuning,
): { s: Score; delta: number; outcome: Outcome } {
  if (kind === 'puff') {
    const streak = s.streak + 1;
    const m = multiplier(tu, streak);
    const delta = tu.points * m * (ev === 'double' ? 2 : 1);
    return {
      s: { ...s, score: s.score + delta, streak, caught: s.caught + 1, maxCombo: Math.max(s.maxCombo, m) },
      delta,
      outcome: 'good',
    };
  }
  if (kind === 'green') return { s: { ...s, streak: 0, greens: s.greens + 1 }, delta: 0, outcome: 'green' };
  if (ev === 'swarm') {
    const score = Math.max(0, s.score - tu.swarmPenalty);
    return {
      s: { ...s, score, streak: 0, worms: s.worms + 1, swarmHits: s.swarmHits + 1 },
      delta: score - s.score,
      outcome: 'swarm',
    };
  }
  return { s: { ...s, streak: 0, worms: s.worms + 1, lives: s.lives - 1 }, delta: 0, outcome: 'worm' };
}

export function applyMiss(s: Score, kind: ItemKind): Score {
  if (kind !== 'puff') return s;
  return { ...s, streak: 0, missed: s.missed + 1 };
}

export function endSwarm(s: Score, tu: Pick<Tuning, 'swarmBonus'>): { s: Score; delta: number } {
  if (s.swarmHits > 0) return { s: { ...s, swarmHits: 0 }, delta: 0 };
  return { s: { ...s, score: s.score + tu.swarmBonus, dodged: s.dodged + 1, swarmHits: 0 }, delta: tu.swarmBonus };
}

export const DESIGN = {
  score: 640,
  left: 31,
  streak: 7,
  basketX: 0.5,
  event: 'double' as EventKind,
  eventLeft: 3,
  items: [
    { kind: 'puff', x: 0.22, y: 0.18 },
    { kind: 'puff', x: 0.7, y: 0.32 },
    { kind: 'worm', x: 0.4, y: 0.46 },
    { kind: 'green', x: 0.82, y: 0.58 },
    { kind: 'puff', x: 0.52, y: 0.7 },
  ] as { kind: ItemKind; x: number; y: number }[],
};
