// Station 3 · ปลูกฝ้าย (G3CottonPlant → G3CottonCare) — rules only, no DOM.
//
// One game, five stages in two phases (docs/05):
//   plant phase: 0 dig (tap the hole) → 1 sow (drag the seed into the hole) → 2 water (hold, gauge, "just right" band)
//   care phase:  3 care (drag weeds out, tap bollworms before they bore in) → 4 harvest (tap the 6 open bolls)
// Every stage scores an accuracy 0..1. rawScore = mean accuracy in percent (0..100); the shared step rule
// (step_rules.cotton "accuracy", shared/src/rules/steps/cotton.ts) turns it into step = round(raw / 10).
// v0.3: every mode can reach step 10 — the mode only picks the seed (water band, sowing tolerance) and the pests.
//
// Time is the game clock in ms (pauses with the game), passed in by the renderer.
import type { DifficultyParams, RawResult } from '@bcq/shared';
import { num, rng, shuffle } from '../_shared/rng';

export type StageId = 'dig' | 'sow' | 'water' | 'care' | 'harvest';
export const STAGES: StageId[] = ['dig', 'sow', 'water', 'care', 'harvest'];
export const DIG = 0;
export const SOW = 1;
export const WATER = 2;
export const CARE = 3;
export const HARVEST = 4;
export const DONE = 5;

/** taps on the hole needed to dig it */
export const DIG_TAPS = 4;
/** bolls to pick (docs/05 "เก็บปุย 6 จุด") */
export const BOLLS = 6;
/** gauge level gained per second of holding */
export const WATER_RATE = 0.25;
/** water accuracy falls from 1 at the band edge to 0 this far (gauge units) outside it */
export const WATER_FALLOFF = 0.3;
/** sowing accuracy is 0 this far from the hole centre (in hole radii) */
export const SOW_ZERO = 1.5;

/** settings.difficulty.cotton.<mode>.seed → how forgiving the plant phase is */
export const SEEDS: Record<string, { band: [number, number]; sowOk: number }> = {
  easy: { band: [0.45, 0.75], sowOk: 0.6 },
  standard: { band: [0.5, 0.7], sowOk: 0.45 },
  hard: { band: [0.55, 0.65], sowOk: 0.3 },
};
/** settings.difficulty.cotton.<mode>.pests → how many pests and how fast bollworms bore in */
export const PESTS: Record<string, { weeds: number; worms: number; harvestWorms: number; wormLifeMs: number; gapMs: number }> = {
  low: { weeds: 2, worms: 2, harvestWorms: 0, wormLifeMs: 4500, gapMs: 2000 },
  normal: { weeds: 3, worms: 3, harvestWorms: 1, wormLifeMs: 3500, gapMs: 1700 },
  high: { weeds: 3, worms: 5, harvestWorms: 2, wormLifeMs: 2600, gapMs: 1300 },
};
/** first pest of the care stage appears this long after the stage starts */
export const FIRST_PEST_MS = 600;
/** harvest: 2 bolls are open at once, then one more opens every BOLL_GAP_MS */
export const BOLL_GAP_MS = 1100;
export const HARVEST_WORM_AT = 1200;
export const HARVEST_WORM_GAP = 1800;

export interface Spec {
  seconds: number;
  band: [number, number];
  sowOk: number;
  weeds: number;
  worms: number;
  harvestWorms: number;
  wormLifeMs: number;
  gapMs: number;
}

export function specFor(params: DifficultyParams): Spec {
  const seed = SEEDS[String(params.seed)] ?? SEEDS.standard;
  const pests = PESTS[String(params.pests)] ?? PESTS.normal;
  return { seconds: num(params.seconds, 120), band: seed.band, sowOk: seed.sowOk, ...pests };
}

// ---- layout (design frame 364 × 622 px inside the 3 px border) ----

/** bg_cottonsoil.webp is 1024 × 1536; its dug hole (centre, radii) in image px */
export const BG = { w: 1024, h: 1536 };
export const HOLE_IMG = { x: 515, y: 565, rx: 135, ry: 70 };
export interface Hole {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}
/** where the hole of the background lands in a frame of w × h (object-fit: cover, centred) */
export function holeIn(w: number, h: number): Hole {
  const s = Math.max(w / BG.w, h / BG.h);
  const ox = (w - BG.w * s) / 2;
  const oy = (h - BG.h * s) / 2;
  return { cx: ox + HOLE_IMG.x * s, cy: oy + HOLE_IMG.y * s, rx: HOLE_IMG.rx * s, ry: HOLE_IMG.ry * s };
}
/** distance from the hole centre in hole radii (ellipse) */
export function holeDist(h: Hole, x: number, y: number): number {
  return Math.hypot((x - h.cx) / h.rx, (y - h.cy) / h.ry);
}
/** a dig tap counts when it lands on the hole (a little extra margin for fingers) */
export const DIG_REACH = 1.25;

/** design frame width; positions below are in design px, x is re-centred on wider frames */
export const FRAME_W = 364;
/** boll centres inside the 300 × 420 plant box (G3CottonCare) */
export const BOLL_AT: { x: number; y: number }[] = [
  { x: 72, y: 228 },
  { x: 232, y: 180 },
  { x: 92, y: 128 },
  { x: 150, y: 60 },
  { x: 236, y: 300 },
  { x: 66, y: 320 },
];
/** bollworm spots (left/top of the 56 × 34 worm, frame px); slot 0 = design */
export const WORM_AT: { x: number; y: number }[] = [
  { x: 40, y: 200 },
  { x: 268, y: 120 },
  { x: 150, y: 150 },
  { x: 250, y: 236 },
  { x: 26, y: 300 },
  { x: 140, y: 270 },
];
/** weed spots (left/top of the 50 × 46 weed, frame px); slot 0 = design */
export const WEED_AT: { x: number; y: number }[] = [
  { x: 260, y: 380 },
  { x: 24, y: 410 },
  { x: 120, y: 470 },
  { x: 290, y: 470 },
];

// ---- state ----

export interface Pest {
  id: number;
  kind: 'weed' | 'worm';
  /** stage it belongs to (CARE or HARVEST) */
  stage: number;
  slot: number;
  /** ms after the stage started */
  at: number;
  state: 'wait' | 'done' | 'gone';
}
export interface Boll {
  slot: number;
  /** ms after the harvest stage started */
  openAt: number;
  picked: boolean;
}
export interface Play {
  spec: Spec;
  stage: number;
  /** game clock (ms) when the current stage started (care / harvest timing) */
  stageStart: number;
  digHits: number;
  digMisses: number;
  /** sowing: distance of the dropped seed from the hole centre in hole radii (null = not sown) */
  sowD: number | null;
  /** water level 0..1 when the last pour stopped */
  level: number;
  /** game clock (ms) when the current pour started (null = not pouring) */
  pourFrom: number | null;
  pests: Pest[];
  bolls: Boll[];
  /** fluff picked (HUD "ปุย n/6") */
  fluff: number;
  /** harvest taps on bolls that had not opened yet */
  wrong: number;
}

export function makePests(spec: Spec, seed: number): Pest[] {
  const r = rng(seed);
  const care = shuffle(r, [...Array(spec.weeds).fill('weed'), ...Array(spec.worms).fill('worm')] as Pest['kind'][]);
  const wormSlots = shuffle(r, WORM_AT.map((_, i) => i));
  const weedSlots = shuffle(r, WEED_AT.map((_, i) => i));
  let w = 0;
  let g = 0;
  const pests: Pest[] = care.map((kind, i) => ({
    id: i,
    kind,
    stage: CARE,
    slot: kind === 'worm' ? wormSlots[w++ % wormSlots.length] : weedSlots[g++ % weedSlots.length],
    at: FIRST_PEST_MS + i * spec.gapMs,
    state: 'wait',
  }));
  for (let k = 0; k < spec.harvestWorms; k++)
    pests.push({ id: pests.length, kind: 'worm', stage: HARVEST, slot: wormSlots[w++ % wormSlots.length], at: HARVEST_WORM_AT + k * HARVEST_WORM_GAP, state: 'wait' });
  return pests;
}

export function makeBolls(seed: number): Boll[] {
  const order = shuffle(rng(seed ^ 0x5bd1e995), BOLL_AT.map((_, i) => i));
  const at = new Array<number>(BOLLS);
  order.forEach((slot, k) => (at[slot] = k < 2 ? 0 : (k - 1) * BOLL_GAP_MS));
  return at.map((openAt, slot) => ({ slot, openAt, picked: false }));
}

export function newPlay(params: DifficultyParams, seed: number): Play {
  const spec = specFor(params);
  return { spec, stage: DIG, stageStart: 0, digHits: 0, digMisses: 0, sowD: null, level: 0, pourFrom: null, pests: makePests(spec, seed), bolls: makeBolls(seed), fluff: 0, wrong: 0 };
}

// ---- accuracy ----

export const digAcc = (hits: number, misses: number) => Math.min(hits, DIG_TAPS) / (DIG_TAPS + misses);
export function sowAcc(d: number | null, ok: number): number {
  if (d == null) return 0;
  if (d <= ok) return 1;
  return Math.max(0, 1 - (d - ok) / (SOW_ZERO - ok));
}
export function waterAcc(level: number, band: [number, number]): number {
  if (level <= 0) return 0;
  const d = level < band[0] ? band[0] - level : level > band[1] ? level - band[1] : 0;
  return Math.max(0, 1 - d / WATER_FALLOFF);
}
export type WaterZone = 'low' | 'ok' | 'high';
export function waterZone(level: number, band: [number, number]): WaterZone {
  return level < band[0] ? 'low' : level > band[1] ? 'high' : 'ok';
}

export function levelAt(s: Play, t: number): number {
  if (s.pourFrom == null) return s.level;
  return Math.min(1, s.level + (Math.max(0, t - s.pourFrom) / 1000) * WATER_RATE);
}

/** accuracy 0..1 of each of the 5 stages at game time t (unfinished stages count what was done so far) */
export function stageAcc(s: Play, t: number): number[] {
  const careP = s.pests.filter((p) => p.stage === CARE);
  const harvP = s.pests.filter((p) => p.stage === HARVEST);
  const done = (ps: Pest[]) => ps.filter((p) => p.state === 'done').length;
  return [
    digAcc(s.digHits, s.digMisses),
    sowAcc(s.sowD, s.spec.sowOk),
    s.stage >= WATER ? waterAcc(levelAt(s, t), s.spec.band) : 0,
    s.stage >= CARE ? (careP.length ? done(careP) / careP.length : 1) : 0,
    s.stage >= HARVEST ? (s.fluff + done(harvP)) / (BOLLS + harvP.length + s.wrong) : 0,
  ];
}

// ---- pests / bolls ----

export function pestVisible(s: Play, p: Pest, t: number): boolean {
  if (p.stage !== s.stage || p.state !== 'wait') return false;
  const rel = t - s.stageStart;
  return rel >= p.at && (p.kind === 'weed' || rel < p.at + s.spec.wormLifeMs);
}
export const visiblePests = (s: Play, t: number) => s.pests.filter((p) => pestVisible(s, p, t));
export const bollOpen = (s: Play, b: Boll, t: number) => s.stage === HARVEST && t - s.stageStart >= b.openAt;

/** worms whose time ran out bore into a boll (missed); a stage whose work is all done moves on */
export function tick(s: Play, t: number): Play {
  if (s.stage !== CARE && s.stage !== HARVEST) return s;
  const rel = t - s.stageStart;
  let pests = s.pests;
  if (pests.some((p) => p.stage === s.stage && p.kind === 'worm' && p.state === 'wait' && rel >= p.at + s.spec.wormLifeMs))
    pests = pests.map((p) => (p.stage === s.stage && p.kind === 'worm' && p.state === 'wait' && rel >= p.at + s.spec.wormLifeMs ? { ...p, state: 'gone' } : p));
  const next = pests === s.pests ? s : { ...s, pests };
  return advance(next, t);
}

function advance(s: Play, t: number): Play {
  const open = s.pests.some((p) => p.stage === s.stage && p.state === 'wait');
  if (s.stage === CARE && !open) return { ...s, stage: HARVEST, stageStart: t };
  if (s.stage === HARVEST && !open && s.bolls.every((b) => b.picked)) return { ...s, stage: DONE, stageStart: t };
  return s;
}

// ---- actions ----

/** a tap on the soil during the dig stage: hit = on the hole */
export function digTap(s: Play, hit: boolean): Play {
  if (s.stage !== DIG) return s;
  if (!hit) return { ...s, digMisses: s.digMisses + 1 };
  const digHits = s.digHits + 1;
  return { ...s, digHits, stage: digHits >= DIG_TAPS ? SOW : DIG };
}

/** the seed is dropped d hole-radii from the hole centre (one seed, one try) */
export function sow(s: Play, d: number): Play {
  if (s.stage !== SOW || !Number.isFinite(d)) return s;
  return { ...s, sowD: Math.max(0, d), stage: WATER };
}

export function pourStart(s: Play, t: number): Play {
  if (s.stage !== WATER || s.pourFrom != null) return s;
  return { ...s, pourFrom: t };
}
export function pourStop(s: Play, t: number): Play {
  if (s.pourFrom == null) return s;
  return { ...s, level: levelAt(s, t), pourFrom: null };
}

/** "ระยะต่อไป ▶": the water level is final, the care phase starts */
export const canNext = (s: Play, t: number) => s.stage === WATER && levelAt(s, t) > 0;
export function nextPhase(s: Play, t: number): Play {
  if (!canNext(s, t)) return s;
  return { ...pourStop(s, t), stage: CARE, stageStart: t };
}

export function catchPest(s: Play, id: number, t: number): Play {
  const p = s.pests.find((q) => q.id === id);
  if (!p || !pestVisible(s, p, t)) return s;
  return advance({ ...s, pests: s.pests.map((q) => (q.id === id ? { ...q, state: 'done' } : q)) }, t);
}

/** tap a boll: open → +1 fluff; not open yet → wrong */
export function pick(s: Play, slot: number, t: number): Play {
  const b = s.bolls[slot];
  if (s.stage !== HARVEST || !b || b.picked) return s;
  if (!bollOpen(s, b, t)) return { ...s, wrong: s.wrong + 1 };
  return advance({ ...s, fluff: s.fluff + 1, bolls: s.bolls.map((q) => (q.slot === slot ? { ...q, picked: true } : q)) }, t);
}

/** stages finished (HUD "n/5") */
export const stagesDone = (s: Play) => Math.min(s.stage, STAGES.length);

// ---- result ----

export function result(s: Play, opts: { t: number; elapsedMs: number; seconds: number; timeUp: boolean }): RawResult {
  const acc = stageAcc(s, opts.t);
  const mean = acc.reduce((a, b) => a + b, 0) / acc.length;
  const timeLeft = opts.timeUp ? 0 : Math.max(0, Math.round((opts.seconds - opts.elapsedMs / 1000) * 10) / 10);
  const done = (stage: number) => s.pests.filter((p) => p.stage === stage && p.state === 'done').length;
  return {
    rawScore: Math.round(mean * 100),
    finishedLevels: stagesDone(s),
    durationMs: Math.round(opts.elapsedMs),
    extra: {
      stage_acc: acc.map((a) => Math.round(a * 100)),
      time_up: opts.timeUp ? 1 : 0,
      timeLeft,
      dig_misses: s.digMisses,
      sow_dist: s.sowD == null ? -1 : Math.round(s.sowD * 100) / 100,
      water_level: Math.round(levelAt(s, opts.t) * 100),
      pests: s.pests.length,
      pests_caught: done(CARE) + done(HARVEST),
      fluff: s.fluff,
      wrong: s.wrong,
    },
  };
}

// ---- design presets (visual tests: G3CottonPlant / G3CottonCare screenshots) ----

/** G3CottonPlant: dug and sown, watering in progress at 62 % ("อีกนิด!"), 1:22 left */
export function designPlantPlay(params: DifficultyParams): Play {
  const s = newPlay(params, 1);
  return { ...s, stage: WATER, digHits: DIG_TAPS, sowD: 0, level: 0.62 };
}
/** G3CottonCare: harvesting, 3/6 fluff, bolls 0 1 3 5 open and 2 4 closed, a bollworm and a weed, 0:41 left */
export function designCarePlay(params: DifficultyParams): Play {
  const s = newPlay(params, 1);
  return {
    ...s,
    stage: HARVEST,
    stageStart: 0,
    digHits: DIG_TAPS,
    sowD: 0,
    level: 0.6,
    fluff: 3,
    pests: [
      { id: 0, kind: 'worm', stage: HARVEST, slot: 0, at: 0, state: 'wait' },
      { id: 1, kind: 'weed', stage: HARVEST, slot: 0, at: 0, state: 'wait' },
    ],
    bolls: BOLL_AT.map((_, slot) => ({ slot, openAt: slot === 2 || slot === 4 ? 1e9 : 0, picked: false })),
  };
}
