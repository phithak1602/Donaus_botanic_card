// Station 10 · AR จับผีเสื้อ: pure rules (no DOM). Virtual butterflies fly around the player in yaw/pitch space; the
// phone's orientation is the view and the sights ring sits in the middle of the play area. A mission names the
// colour to catch; aim a butterfly into the ring and tap "จับ" (or the butterfly itself). Wrong colour = not counted
// (docs/05). rawScore = butterflies of the right colour caught (shared/src/rules/steps/butterfly_ar.ts: step = count).
//
// Missions: one per species in play (settings.difficulty.butterfly_ar.<mode>.species), each colour is the target once,
// the 10 targets are split between them (3 species → 4/3/3), as the design's "ภารกิจ 2/3".
import type { DifficultyParams, RawResult } from '@bcq/shared';
import { num, rng, shuffle } from '../_shared/rng';
import { angleDiff, wrap360, type View } from '../_shared/gyro';

export type Species = 'orange' | 'blue' | 'yellow' | 'pink';
/** the 3 colours of the design first (bfly_* images); pink = 4th species of hard mode */
export const SPECIES: Species[] = ['orange', 'blue', 'yellow', 'pink'];

/** vertical field of view of the virtual camera: px per degree = game height / V_FOV */
export const V_FOV = 70;
/** sights ring radius (px): the design ring is 150 px wide */
export const RING_R = 75;
/** butterfly box (px), design 64 */
export const BFLY_PX = 64;
export const PITCH_MIN = -20;
export const PITCH_MAX = 28;
/** ms before a caught butterfly's spot gets a new one */
export const RESPAWN_MS = 1200;

/** Flight per speed key: a new waypoint every segMs, within ±range° of the butterfly's home. */
export const FLIGHT: Record<'slow' | 'normal' | 'erratic', { segMs: number; range: number; pitchRange: number }> = {
  slow: { segMs: 3200, range: 12, pitchRange: 8 },
  normal: { segMs: 2000, range: 16, pitchRange: 10 },
  /** hard "บางตัวเปลี่ยนทิศเร็ว": short straight legs with sharp turns */
  erratic: { segMs: 750, range: 14, pitchRange: 10 },
};
/** share of the flock that flies erratically when settings say `erratic: true` */
export const ERRATIC_SHARE = 0.4;

export interface BflyConfig {
  seconds: number;
  targets: number;
  species: number;
  speed: 'slow' | 'normal';
  erratic: boolean;
  /** butterflies in the air at once */
  flock: number;
  /** targets per mission (sum = targets) */
  quotas: number[];
}

export function configFor(params: DifficultyParams): BflyConfig {
  const p = (params ?? {}) as Record<string, unknown>;
  const targets = Math.max(1, Math.floor(num(p.targets, 10)));
  const species = Math.max(1, Math.min(SPECIES.length, Math.floor(num(p.species, 3))));
  const missions = Math.min(species, targets);
  const quotas = Array.from(
    { length: missions },
    (_, i) => Math.floor(targets / missions) + (i < targets % missions ? 1 : 0),
  );
  return {
    seconds: num(p.seconds, 60),
    targets,
    species,
    speed: p.speed === 'slow' ? 'slow' : 'normal',
    erratic: p.erratic === true,
    flock: Math.max(species + 1, Math.floor(num(p.flock, species * 2 + 1))),
    quotas,
  };
}

/** One butterfly. A slot keeps its home yaw; a caught butterfly is replaced in its slot (gen + 1) after RESPAWN_MS. */
export interface Bfly {
  slot: number;
  gen: number;
  species: Species;
  /** centre of its sector (yaw) and its mean pitch */
  home: number;
  homePitch: number;
  erratic: boolean;
  /** game time (ms) it appears */
  bornMs: number;
  /** design preset: fixed spot */
  fixed?: { yaw: number; pitch: number };
}

export interface BflyGame {
  seed: number;
  cfg: BflyConfig;
  /** species in play */
  chosen: Species[];
  /** target colour of each mission */
  order: Species[];
}

export interface BflyState {
  flock: Bfly[];
  caught: number;
  wrong: number;
  misses: number;
  /** current mission index */
  mission: number;
  /** caught in the current mission */
  inMission: number;
}

const mix = (seed: number, a: number, b: number) =>
  (seed ^ Math.imul(a + 1, 0x9e3779b1)) + Math.imul(b + 1, 0x85ebca6b);

/** Species in play, mission order and the first flock: every species gets ≥ 2 butterflies, spread all around. */
export function makeGame(cfg: BflyConfig, seed: number): { game: BflyGame; st: BflyState } {
  const r = rng(seed);
  const chosen = SPECIES.slice(0, cfg.species);
  const order = shuffle(r, chosen).slice(0, cfg.quotas.length);
  const kinds = Array.from({ length: cfg.flock }, (_, i) => chosen[i % chosen.length]);
  const placed = shuffle(r, kinds);
  const sector = 360 / cfg.flock;
  const offset = r() * sector;
  const nErratic = cfg.erratic ? Math.max(1, Math.round(cfg.flock * ERRATIC_SHARE)) : 0;
  const erraticSlots = new Set(
    shuffle(
      r,
      placed.map((_, i) => i),
    ).slice(0, nErratic),
  );
  const flock: Bfly[] = placed.map((species, slot) => ({
    slot,
    gen: 0,
    species,
    home: wrap360(offset + slot * sector + sector / 2),
    homePitch: Math.round((PITCH_MIN + PITCH_MAX) / 2 + (r() * 2 - 1) * 6),
    erratic: erraticSlots.has(slot),
    bornMs: 0,
  }));
  return {
    game: { seed, cfg, chosen, order },
    st: { flock, caught: 0, wrong: 0, misses: 0, mission: 0, inMission: 0 },
  };
}

export const targetOf = (game: BflyGame, st: BflyState): Species | null => game.order[st.mission] ?? null;
export const isDone = (game: BflyGame, st: BflyState) => st.caught >= game.cfg.targets;
export const isAlive = (b: Bfly, tMs: number) => tMs >= b.bornMs;

const flightOf = (game: BflyGame, b: Bfly) => (b.erratic ? FLIGHT.erratic : FLIGHT[game.cfg.speed]);

function waypoint(game: BflyGame, b: Bfly, k: number) {
  const f = flightOf(game, b);
  const r = rng(mix(game.seed, b.slot * 64 + b.gen, k));
  return { yaw: b.home + (r() * 2 - 1) * f.range, pitch: b.homePitch + (r() * 2 - 1) * f.pitchRange };
}

/** Where a butterfly is at game time tMs: it flies from waypoint to waypoint (eased, or straight when erratic). */
export function posAt(game: BflyGame, b: Bfly, tMs: number): { yaw: number; pitch: number } {
  if (b.fixed) return b.fixed;
  const f = flightOf(game, b);
  const t = Math.max(0, tMs - b.bornMs) + ((b.slot * 397) % f.segMs);
  const k = Math.floor(t / f.segMs);
  const u = (t - k * f.segMs) / f.segMs;
  const e = b.erratic ? u : u * u * (3 - 2 * u);
  const a = waypoint(game, b, k);
  const c = waypoint(game, b, k + 1);
  const pitch = a.pitch + (c.pitch - a.pitch) * e;
  return { yaw: wrap360(a.yaw + (c.yaw - a.yaw) * e), pitch: Math.max(PITCH_MIN, Math.min(PITCH_MAX, pitch)) };
}

/** The play area on screen: w × h px, k px per degree; the ring is at its centre. */
export interface Screen {
  w: number;
  h: number;
  k: number;
}

export function project(spot: { yaw: number; pitch: number }, view: View, scr: Screen): { x: number; y: number } {
  return { x: scr.w / 2 + angleDiff(spot.yaw, view.yaw) * scr.k, y: scr.h / 2 - (spot.pitch - view.pitch) * scr.k };
}

export interface OnScreen {
  b: Bfly;
  x: number;
  y: number;
  /** distance (px) from the ring centre */
  d: number;
  visible: boolean;
}

/** Every butterfly in the air with its screen position (visible = its box touches the play area). */
export function placeAll(game: BflyGame, st: BflyState, view: View, scr: Screen, tMs: number): OnScreen[] {
  const half = BFLY_PX / 2;
  return st.flock
    .filter((b) => isAlive(b, tMs))
    .map((b) => {
      const { x, y } = project(posAt(game, b, tMs), view, scr);
      const visible = x > -half && x < scr.w + half && y > -half && y < scr.h + half;
      return { b, x, y, d: Math.hypot(x - scr.w / 2, y - scr.h / 2), visible };
    });
}

/** The butterfly the sights lock on: the nearest one of the mission colour inside the ring, else the nearest. */
export function lockOn(list: OnScreen[], target: Species | null): OnScreen | null {
  const inRing = list.filter((s) => s.d <= RING_R);
  if (!inRing.length) return null;
  const pick = (a: OnScreen[]) => a.reduce((m, s) => (s.d < m.d ? s : m));
  const right = inRing.filter((s) => s.b.species === target);
  return right.length ? pick(right) : pick(inRing);
}

/**
 * Where to turn for the mission colour (owner, 2026-12-08: "sometimes the colour asked for cannot be found": the
 * butterflies fly all around the player and the ones of a colour can all be behind): null while one of that colour
 * is on screen, else the screen direction (degrees, 0 = right, 90 = down) of the nearest one, and its slot.
 */
export function guideTo(list: OnScreen[], target: Species | null, scr: Screen): { angle: number; slot: number } | null {
  if (!target) return null;
  const mine = list.filter((s) => s.b.species === target);
  if (!mine.length || mine.some((s) => s.visible)) return null;
  const near = mine.reduce((m, s) => (s.d < m.d ? s : m));
  return { angle: (Math.atan2(near.y - scr.h / 2, near.x - scr.w / 2) * 180) / Math.PI, slot: near.b.slot };
}

export type CatchOutcome = 'hit' | 'mission' | 'done' | 'wrong' | 'miss';

/** Species of the butterfly that replaces a caught one: the target while fewer than 2 of it fly, else seeded pick. */
function respawnSpecies(game: BflyGame, st: BflyState, slot: number, gen: number, tMs: number): Species {
  const target = targetOf(game, st);
  if (target) {
    const flying = st.flock.filter(
      (b) => b.slot !== slot && b.species === target && b.bornMs <= tMs + RESPAWN_MS,
    ).length;
    if (flying < 2) return target;
  }
  const r = rng(mix(game.seed, slot + 1000, gen));
  if (target && r() < 0.5) return target;
  return game.chosen[Math.floor(r() * game.chosen.length) % game.chosen.length];
}

/**
 * A catch attempt at game time tMs (the "จับ" button, or a tap on butterfly `slot`, which only counts when it is in
 * the ring). Right colour → counted, the butterfly is gone and a new one comes to its spot; wrong colour → not
 * counted (it stays); nothing in the ring → miss.
 */
export function tryCatch(
  game: BflyGame,
  st: BflyState,
  view: View,
  scr: Screen,
  tMs: number,
  slot?: number,
): { st: BflyState; outcome: CatchOutcome; hit: OnScreen | null } {
  if (isDone(game, st)) return { st, outcome: 'miss', hit: null };
  const list = placeAll(game, st, view, scr, tMs);
  const target = targetOf(game, st);
  let hit: OnScreen | null;
  if (slot != null) {
    const s = list.find((x) => x.b.slot === slot) ?? null;
    hit = s && s.d <= RING_R ? s : null;
  } else hit = lockOn(list, target);
  if (!hit) return { st: { ...st, misses: st.misses + 1 }, outcome: 'miss', hit: null };
  if (hit.b.species !== target) return { st: { ...st, wrong: st.wrong + 1 }, outcome: 'wrong', hit };
  const caught = st.caught + 1;
  let mission = st.mission;
  let inMission = st.inMission + 1;
  let outcome: CatchOutcome = 'hit';
  if (inMission >= (game.cfg.quotas[mission] ?? Infinity)) {
    mission++;
    inMission = 0;
    outcome = caught >= game.cfg.targets ? 'done' : 'mission';
  }
  const next: BflyState = { ...st, caught, mission, inMission };
  const gen = hit.b.gen + 1;
  const reborn: Bfly = {
    ...hit.b,
    gen,
    fixed: undefined,
    bornMs: tMs + RESPAWN_MS,
    species: respawnSpecies(game, next, hit.b.slot, gen, tMs),
  };
  next.flock = st.flock.map((b) => (b.slot === hit!.b.slot ? reborn : b));
  return { st: next, outcome, hit };
}

export function resultOf(
  game: BflyGame,
  st: BflyState,
  durationMs: number,
  timeUp: boolean,
  events: RawResult['events'],
): RawResult {
  return {
    rawScore: st.caught,
    durationMs: Math.round(durationMs),
    events,
    extra: {
      targets: game.cfg.targets,
      caught: st.caught,
      wrong: st.wrong,
      misses: st.misses,
      missions: game.cfg.quotas.length,
      missions_done: Math.min(st.mission, game.cfg.quotas.length),
      time_up: timeUp ? 1 : 0,
    },
  };
}

// ------------------------------------------------------------------ design preset (visual test)

/** Design screenshot: 3 species, mission 2/3 = orange, 5/10 caught, 0:33 left; 4 butterflies drawn with the design's SMIL. */
export const DESIGN = {
  seconds: 33,
  order: ['blue', 'orange', 'yellow'] as Species[],
  caught: 5,
  /** butterflies in the play area: top-left of the svg box, box size, the design's flight path + duration */
  birds: [
    {
      species: 'orange' as Species,
      x: 60,
      y: 60,
      size: 64,
      path: '0 0;60 30;120 -10;40 -30;0 0',
      dur: '4s',
      lock: false,
    },
    {
      species: 'blue' as Species,
      x: 250,
      y: 220,
      size: 64,
      path: '0 0;-70 20;-30 70;20 30;0 0',
      dur: '3.4s',
      lock: false,
    },
    {
      species: 'yellow' as Species,
      x: 70,
      y: 330,
      size: 64,
      path: '0 0;50 -40;110 0;50 40;0 0',
      dur: '3s',
      lock: false,
    },
    { species: 'orange' as Species, x: 195, y: 215, size: 70, path: '0 0;4 -3;0 0', dur: '1s', lock: true },
  ],
  /** "+1" spot in the play area */
  plus: { x: 250, y: 120 },
};

export function designGame(): { game: BflyGame; st: BflyState } {
  const cfg = configFor({ seconds: 60, targets: 10, species: 3 });
  const game: BflyGame = { seed: 0, cfg, chosen: ['orange', 'blue', 'yellow'], order: DESIGN.order };
  const flock: Bfly[] = DESIGN.birds.map((d, slot) => ({
    slot,
    gen: 0,
    species: d.species,
    home: 0,
    homePitch: 0,
    erratic: false,
    bornMs: 0,
    fixed: { yaw: 0, pitch: 0 },
  }));
  // quotas 4/3/3: mission 1 done (4) + 1 of mission 2 = 5
  return {
    game,
    st: { flock, caught: DESIGN.caught, wrong: 0, misses: 0, mission: 1, inMission: DESIGN.caught - cfg.quotas[0] },
  };
}
