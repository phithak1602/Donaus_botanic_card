import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep } from '@bcq/shared';
import {
  DESIGN,
  MIN_HIT_RADIUS_PX,
  POL_MAX,
  POL_MIN,
  ZOOM_MAX,
  ZOOM_MIN,
  angleTo,
  bugCenter,
  bugLook,
  camouflageLevel,
  cameraPos,
  clampView,
  clumpAnchors,
  configFor,
  defaultView,
  designPlay,
  dist,
  dot,
  facesCamera,
  fitDistance,
  hintOrder,
  hintUnlockInS,
  hintsReady,
  len,
  lerpView,
  makeClump,
  newPlay,
  panBy,
  placeBugs,
  resolveTap,
  result,
  rotateBy,
  segSegDist,
  stemBasis,
  stemPoint,
  takeHint,
  timeLeftMs,
  viewFacing,
  visibleFromNormal,
  zoomBy,
  type Config,
  type Play,
  type TapCandidate,
} from './logic';

const D = DEFAULT_SETTINGS.difficulty.leafseeker as Record<'easy' | 'medium' | 'hard', Record<string, unknown>>;
const cfgOf = (m: 'easy' | 'medium' | 'hard') => configFor(D[m] as any);
const clump = makeClump();
const anchors = clumpAnchors(clump);

describe('configFor (settings.difficulty.leafseeker)', () => {
  it('reads seconds / bugs / hint / penalty / camouflage per mode', () => {
    expect(cfgOf('easy')).toEqual({ seconds: 120, bugs: 10, hintAfterS: 20, penaltyS: 5, camouflage: 0.5 });
    expect(cfgOf('medium')).toEqual({ seconds: 90, bugs: 10, hintAfterS: 45, penaltyS: 5, camouflage: 0.5 });
    expect(cfgOf('hard')).toEqual({ seconds: 75, bugs: 10, hintAfterS: null, penaltyS: 5, camouflage: 0.8 });
  });
  it('falls back safely on missing or bad values', () => {
    expect(configFor({} as any)).toEqual({ seconds: 90, bugs: 10, hintAfterS: null, penaltyS: 5, camouflage: 0.5 });
    expect(configFor({ bugs: 99, seconds: -3, hint_after_s: 0, wrong_tap_penalty_s: -1 } as any)).toMatchObject({ bugs: 20, seconds: 1, hintAfterS: null, penaltyS: 0 });
  });
  it('camouflage: strong > standard > light, numbers clamped', () => {
    expect(camouflageLevel('strong')).toBeGreaterThan(camouflageLevel(undefined));
    expect(camouflageLevel(undefined)).toBeGreaterThan(camouflageLevel('light'));
    expect(camouflageLevel(3)).toBe(1);
    expect(camouflageLevel(-1)).toBe(0);
  });
  it('stronger camouflage = more stem green and a smaller bug', () => {
    const a = bugLook(camouflageLevel(undefined)), b = bugLook(camouflageLevel('strong'));
    expect(b.tint).toBeGreaterThan(a.tint);
    expect(b.scale).toBeLessThan(a.scale);
  });
});

describe('geometry', () => {
  it('segment distance', () => {
    expect(segSegDist([0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0])).toBeCloseTo(1);
    expect(segSegDist([0, 0, 0], [1, 0, 0], [0.5, -1, 1], [0.5, 1, 1])).toBeCloseTo(1);
    expect(segSegDist([0, 0, 0], [1, 0, 0], [2, 0, 0], [3, 0, 0])).toBeCloseTo(1);
    expect(segSegDist([0, 0, 0], [0, 0, 0], [0, 3, 0], [0, 3, 0])).toBeCloseTo(3);
    expect(segSegDist([0, -1, 0], [0, 1, 0], [-1, 0, 0], [1, 0, 0])).toBeCloseTo(0);
  });
  it('the clump: 8 upright stems, unit directions, basis perpendicular', () => {
    expect(clump.stems).toHaveLength(8);
    for (const s of clump.stems) {
      expect(len(s.dir)).toBeCloseTo(1);
      expect(s.dir[1]).toBeGreaterThan(0.8);
      const { u, v } = stemBasis(s);
      expect(dot(u, s.dir)).toBeCloseTo(0);
      expect(dot(v, s.dir)).toBeCloseTo(0);
      expect(dot(u, v)).toBeCloseTo(0);
    }
    expect(clump.height).toBeGreaterThan(stemPoint(clump.stems[0], 8)[1]);
  });
  it('anchors sit on the stem surface with outward normals', () => {
    expect(anchors.length).toBeGreaterThan(100);
    for (const a of anchors) {
      const s = clump.stems[a.stem];
      expect(len(a.n)).toBeCloseTo(1);
      expect(dot(a.n, s.dir)).toBeCloseTo(0);
      expect(a.seg).toBeGreaterThanOrEqual(1);
      expect(segSegDist(a.p, a.p, s.base, stemPoint(s, s.segments))).toBeCloseTo(s.radius, 5);
    }
  });
  it('visibility along the normal: a spot facing into the clump centre is hidden, most outer spots are not', () => {
    const vis = anchors.filter((a) => visibleFromNormal(a, clump));
    expect(vis.length).toBeGreaterThan(30);
    expect(vis.length).toBeLessThan(anchors.length);
  });
});

describe('placeBugs', () => {
  it('is deterministic per seed and differs between seeds', () => {
    const a = placeBugs(anchors, clump, 10, 42), b = placeBugs(anchors, clump, 10, 42), c = placeBugs(anchors, clump, 10, 43);
    expect(a).toEqual(b);
    expect(a.map((x) => x.p)).not.toEqual(c.map((x) => x.p));
  });
  it('places exactly the count, ids 0..n-1, spread out and visible from their side', () => {
    for (let seed = 1; seed < 40; seed++) {
      const bugs = placeBugs(anchors, clump, 10, seed);
      expect(bugs.map((b) => b.id)).toEqual([...Array(10).keys()]);
      for (const b of bugs) {
        expect(visibleFromNormal({ stem: b.stem, seg: 1, p: b.p, n: b.n }, clump)).toBe(true);
        expect(['fly', 'ant']).toContain(b.kind);
      }
      for (let i = 0; i < bugs.length; i++) for (let j = i + 1; j < bugs.length; j++) expect(dist(bugs[i].p, bugs[j].p)).toBeGreaterThan(0.2);
      const perStem = new Map<number, number>();
      bugs.forEach((b) => perStem.set(b.stem, (perStem.get(b.stem) ?? 0) + 1));
      expect(perStem.size).toBeGreaterThanOrEqual(4);
    }
  });
  it('bugs on every side: some need the clump turned round', () => {
    let back = 0;
    for (let seed = 1; seed < 20; seed++) back += placeBugs(anchors, clump, 10, seed).filter((b) => b.n[2] < 0).length;
    expect(back).toBeGreaterThan(19 * 2);
  });
  it('stronger camouflage → smaller sprites; sprite centre lifted off the surface', () => {
    const plain = placeBugs(anchors, clump, 10, 5, 0.5)[0], strong = placeBugs(anchors, clump, 10, 5, 0.8)[0];
    expect(strong.size).toBeLessThan(plain.size);
    expect(dist(bugCenter(plain), plain.p)).toBeGreaterThan(0.05);
  });
  it('more bugs than spread-out spots still places them all', () => {
    expect(placeBugs(anchors, clump, 20, 9)).toHaveLength(20);
  });
});

describe('camera', () => {
  const v0 = defaultView(clump);
  it('drag rotates, polar and zoom are clamped, azimuth wraps', () => {
    const v = rotateBy(v0, clump, 100, 0);
    expect(v.az).toBeLessThan(v0.az);
    expect(rotateBy(v0, clump, 0, 10_000).pol).toBe(POL_MIN);
    expect(rotateBy(v0, clump, 0, -10_000).pol).toBe(POL_MAX);
    expect(zoomBy(v0, clump, 100).zoom).toBe(ZOOM_MAX);
    expect(zoomBy(v0, clump, 0.001).zoom).toBe(ZOOM_MIN);
    const w = clampView({ ...v0, az: 7 }, clump);
    expect(w.az).toBeCloseTo(7 - 2 * Math.PI);
    expect(panBy(v0, clump, 100).ty).toBeCloseTo(clump.height * 0.9);
  });
  it('camera position: front view on +z at the fitted distance', () => {
    const d = fitDistance(clump, 364 / 674, 40);
    const p = cameraPos(v0, d);
    expect(p[2]).toBeGreaterThan(0);
    expect(Math.abs(p[0])).toBeLessThan(1e-9);
    expect(Math.hypot(p[0], p[1] - v0.ty, p[2])).toBeCloseTo(d);
    expect(len(cameraPos({ ...v0, zoom: 2 }, d).map((x, i) => x - [0, v0.ty, 0][i]) as any)).toBeCloseTo(d / 2);
    // wider canvas → width no longer limits
    expect(fitDistance(clump, 2, 40)).toBeLessThan(fitDistance(clump, 0.3, 40));
  });
  it('viewFacing puts the camera on the bug side; lerp takes the short way', () => {
    const bugs = placeBugs(anchors, clump, 10, 7);
    for (const b of bugs) {
      const v = viewFacing(b, v0, clump);
      expect(facesCamera(b, cameraPos(v, 8))).toBe(true);
    }
    const a = { ...v0, az: 3 }, b = { ...v0, az: -3 };
    const mid = lerpView(a, b, 0.5);
    expect(Math.abs(angleTo(mid.az, Math.PI))).toBeLessThan(0.01);
  });
});

describe('taps', () => {
  const cfg = cfgOf('medium');
  const c = (id: number, distPx: number, visible = true, radiusPx = 20): TapCandidate => ({ id, distPx, visible, radiusPx });
  it('the nearest visible unfound bug within its radius is found', () => {
    const r = resolveTap(newPlay(), cfg, [c(1, 25), c(2, 10), c(3, 5, false)], true);
    expect(r.outcome).toEqual({ type: 'found', id: 2 });
    expect(r.play.found).toEqual([2]);
    expect(r.play.misses).toBe(0);
  });
  it('the hit radius is never below MIN_HIT_RADIUS_PX (≥ 44 px target)', () => {
    expect(MIN_HIT_RADIUS_PX * 2).toBeGreaterThanOrEqual(44);
    expect(resolveTap(newPlay(), cfg, [c(1, MIN_HIT_RADIUS_PX, true, 5)], true).outcome.type).toBe('found');
    expect(resolveTap(newPlay(), cfg, [c(1, 40, true, 45)], true).outcome.type).toBe('found');
  });
  it('a wrong tap on the plant costs wrong_tap_penalty_s', () => {
    const r = resolveTap(newPlay(), cfg, [c(1, 80)], true);
    expect(r.outcome.type).toBe('wrong');
    expect(r.play.misses).toBe(1);
    expect(r.play.penaltyMs).toBe(5000);
    expect(timeLeftMs(cfg, r.play, 10_000)).toBe(75_000);
  });
  it('a hidden bug behind a stem cannot be tapped (wrong tap)', () => {
    expect(resolveTap(newPlay(), cfg, [c(1, 2, false)], true).outcome.type).toBe('wrong');
  });
  it('tapping empty air or a bug already found is free', () => {
    expect(resolveTap(newPlay(), cfg, [c(1, 80)], false)).toEqual({ play: newPlay(), outcome: { type: 'none' } });
    const p: Play = { ...newPlay(), found: [1] };
    expect(resolveTap(p, cfg, [c(1, 3)], true)).toEqual({ play: p, outcome: { type: 'none' } });
  });
  it('a found bug next to an unfound one: the unfound one counts', () => {
    const p: Play = { ...newPlay(), found: [1] };
    expect(resolveTap(p, cfg, [c(1, 2), c(4, 12)], true).outcome).toEqual({ type: 'found', id: 4 });
  });
  it('finding the last bug wins; taps after that do nothing', () => {
    let p: Play = newPlay();
    for (let i = 0; i < cfg.bugs; i++) p = resolveTap(p, cfg, [c(i, 1)], true).play;
    expect(p.status).toBe('won');
    expect(resolveTap(p, cfg, [c(0, 99)], true).outcome.type).toBe('none');
  });
  it('the clock never goes below zero', () => {
    const p: Play = { ...newPlay(), penaltyMs: 200_000 };
    expect(timeLeftMs(cfg, p, 0)).toBe(0);
  });
});

describe('hints', () => {
  const easy = cfgOf('easy'), medium = cfgOf('medium'), hard = cfgOf('hard');
  it('unlock after hint_after_s and every hint_after_s after that', () => {
    expect(hintsReady(easy, newPlay(), 19_999)).toBe(0);
    expect(hintsReady(easy, newPlay(), 20_000)).toBe(1);
    expect(hintsReady(medium, newPlay(), 44_000)).toBe(0);
    expect(hintsReady(medium, newPlay(), 45_000)).toBe(1);
    expect(hintsReady(easy, { ...newPlay(), hintsUsed: 1 }, 30_000)).toBe(0);
    expect(hintsReady(easy, { ...newPlay(), hintsUsed: 1 }, 40_000)).toBe(1);
    expect(hintUnlockInS(easy, newPlay(), 12_500)).toBe(8);
    expect(hintUnlockInS(easy, newPlay(), 25_000)).toBe(0);
  });
  it('hard has no hints', () => {
    expect(hintsReady(hard, newPlay(), 70_000)).toBe(0);
    expect(hintUnlockInS(hard, newPlay(), 70_000)).toBeNull();
    expect(takeHint(newPlay(), hard, 70_000, [1, 2])).toEqual(newPlay());
  });
  it('a hint points at the first unfound bug of the order and is cleared when that bug is found', () => {
    const p0: Play = { ...newPlay(), found: [3] };
    const p = takeHint(p0, easy, 21_000, [3, 5, 1]);
    expect(p.hint).toBe(5);
    expect(p.hintsUsed).toBe(1);
    expect(takeHint(p, easy, 21_000, [5])).toBe(p); // none left until 40 s
    const r = resolveTap(p, easy, [{ id: 5, distPx: 1, radiusPx: 20, visible: true }], true);
    expect(r.play.hint).toBeNull();
  });
  it('hintOrder: bugs facing the camera first, found bugs left out', () => {
    const bugs = placeBugs(anchors, clump, 10, 11);
    const cam = cameraPos(defaultView(clump), 8);
    const order = hintOrder(bugs, { ...newPlay(), found: [0] }, cam, [0, clump.height / 2, 0]);
    expect(order).not.toContain(0);
    expect(order).toHaveLength(9);
    const first = bugs[order[0]], last = bugs[order[order.length - 1]];
    expect(first.n[2]).toBeGreaterThan(last.n[2]);
  });
});

describe('result → step (shared step rule: count, max 10)', () => {
  const step = (n: number, m: 'easy' | 'medium' | 'hard' = 'medium') => computeStep('leafseeker', { rawScore: n, durationMs: 1 }, m, DEFAULT_SETTINGS);
  it('raw values: rawScore = found, extras', () => {
    const cfg: Config = cfgOf('medium');
    const p: Play = { ...newPlay(), found: [1, 2, 3], misses: 2, penaltyMs: 10_000, hintsUsed: 1 };
    expect(result(p, cfg, { elapsedMs: 61_234.4, timeUp: true })).toEqual({
      rawScore: 3,
      durationMs: 61_234,
      extra: { found: 3, bugs: 10, misses: 2, penalty_s: 10, hints_used: 1, time_up: 1 },
    });
    expect(result(newPlay(), cfg, { elapsedMs: 5, timeUp: false }).extra!.time_up).toBe(0);
  });
  it('step = bugs found (0–10) in every mode', () => {
    for (const m of ['easy', 'medium', 'hard'] as const) {
      expect(step(0, m)).toBe(0);
      expect(step(6, m)).toBe(6);
      expect(step(10, m)).toBe(10);
    }
  });
});

describe('design preset', () => {
  it('6/10 found, one wrong tap', () => {
    const p = designPlay(cfgOf('medium'));
    expect(p.found).toHaveLength(DESIGN.found);
    expect(p.misses).toBe(1);
    expect(p.penaltyMs).toBe(5000);
    expect(DESIGN.marks.filter((m) => m.ok)).toHaveLength(2);
  });
});
