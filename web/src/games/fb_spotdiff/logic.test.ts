import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep, type Mode, type RawResult } from '@bcq/shared';
import {
  HIT_PX,
  KIND_IMAGES,
  SLOTS,
  configFor,
  coverPoint,
  designScene,
  emptyState,
  hitTest,
  isComplete,
  makeScene,
  resultOf,
  staffPair,
  staffScene,
  tap,
  type Scene,
  type SpotState,
} from './logic';

const D = DEFAULT_SETTINGS.difficulty.fb_spotdiff;
const stepFor = (raw: RawResult, mode: Mode) => computeStep('fb_spotdiff', raw, mode, DEFAULT_SETTINGS);
const F = { w: 360, h: 300 };

function findAll(scene: Scene, n = scene.spots.length): SpotState {
  let st = emptyState();
  for (const s of scene.spots.slice(0, n)) st = tap(st, hitTest(scene, st.found, s.cx * F.w, s.cy * F.h, F)).st;
  return st;
}

describe('fb_spotdiff config + scene', () => {
  it('reads the 3 modes from settings', () => {
    expect(configFor(D.easy)).toEqual({ seconds: 120, differences: 6 });
    expect(configFor(D.medium)).toEqual({ seconds: 90, differences: 8 });
    expect(configFor(D.hard)).toEqual({ seconds: 75, differences: 10 });
    expect(configFor({})).toEqual({ seconds: 90, differences: 8 });
  });
  it('draws `differences` edits on distinct slots, seeded', () => {
    for (const m of ['easy', 'medium', 'hard'] as Mode[]) {
      const cfg = configFor(D[m]);
      const s = makeScene(cfg, 11);
      expect(s.spots).toHaveLength(cfg.differences);
      expect(new Set(s.spots.map((x) => `${x.left},${x.top}`)).size).toBe(cfg.differences);
      expect(makeScene(cfg, 11)).toEqual(s);
    }
    expect(makeScene(configFor(D.hard), 1)).not.toEqual(makeScene(configFor(D.hard), 2));
  });
  it('never more edits than slots', () => {
    expect(makeScene({ seconds: 60, differences: 40 }, 1).spots).toHaveLength(SLOTS.length);
  });
  it('every edit uses a picture of its kind; slots under the "ต้นฉบับ" pill are only added edits', () => {
    for (let seed = 0; seed < 30; seed++) {
      for (const s of makeScene(configFor(D.hard), seed).spots) {
        expect(KIND_IMAGES[s.kind]).toContain(s.img);
        const slot = SLOTS.find((x) => x.left === s.left && x.top === s.top)!;
        if (slot.addedOnly) expect(s.kind).toBe('added');
        expect(s.cx).toBeGreaterThan(0);
        expect(s.cx).toBeLessThan(1);
        expect(s.cy).toBeGreaterThan(0);
        expect(s.cy).toBeLessThan(1);
      }
    }
  });
  it('tap targets of different slots do not overlap', () => {
    const s = makeScene({ seconds: 60, differences: SLOTS.length }, 3);
    for (const a of s.spots)
      for (const b of s.spots) if (a.id < b.id) expect(Math.hypot((a.cx - b.cx) * F.w, (a.cy - b.cy) * F.h)).toBeGreaterThan(HIT_PX * 1.5);
  });
});

describe('fb_spotdiff taps', () => {
  const scene = makeScene(configFor(D.medium), 5);
  it('a tap near a difference finds it; the same spot again is a miss', () => {
    const s = scene.spots[0];
    let r = tap(emptyState(), hitTest(scene, [], s.cx * F.w + 10, s.cy * F.h - 10, F));
    expect(r.outcome).toBe('found');
    expect(r.st.found).toEqual([s.id]);
    r = tap(r.st, hitTest(scene, r.st.found, s.cx * F.w, s.cy * F.h, F));
    expect(r.outcome).toBe('miss');
    expect(r.st.misses).toBe(1);
  });
  it('a tap far from every difference is a miss', () => {
    const far = { x: -200, y: -200 };
    expect(hitTest(scene, [], far.x, far.y, F)).toBeNull();
    expect(tap(emptyState(), null)).toEqual({ st: { found: [], misses: 1 }, outcome: 'miss' });
  });
  it('complete when every difference is found', () => {
    const st = findAll(scene);
    expect(st.found).toHaveLength(8);
    expect(isComplete(st, scene)).toBe(true);
    expect(isComplete(emptyState(), { spots: [], original: null, edited: null })).toBe(false);
  });
});

describe('fb_spotdiff result → step (ratio of differences)', () => {
  it('all found → step 10 in every mode', () => {
    for (const m of ['easy', 'medium', 'hard'] as Mode[]) {
      const scene = makeScene(configFor(D[m]), 8);
      const raw = resultOf(findAll(scene), scene, 30000, false, undefined);
      expect(raw.rawScore).toBe(configFor(D[m]).differences);
      expect(raw.extra).toMatchObject({ differences: configFor(D[m]).differences, misses: 0, time_up: 0 });
      expect(stepFor(raw, m)).toBe(10);
    }
  });
  it('step = round(found ÷ differences × 10): easy 2/6 → 3, hard 4/10 → 4 (time up)', () => {
    const e = makeScene(configFor(D.easy), 1);
    expect(stepFor(resultOf(findAll(e, 2), e, 1, true, undefined), 'easy')).toBe(3);
    const h = makeScene(configFor(D.hard), 1);
    const raw = resultOf(findAll(h, 4), h, 75000, true, undefined);
    expect(raw.extra).toMatchObject({ found: 4, time_up: 1 });
    expect(stepFor(raw, 'hard')).toBe(4);
  });
  it('misses do not lower the step', () => {
    const scene = makeScene(configFor(D.medium), 1);
    let st = findAll(scene);
    for (let i = 0; i < 5; i++) st = tap(st, null).st;
    const raw = resultOf(st, scene, 1, false, undefined);
    expect(raw.extra).toMatchObject({ misses: 5 });
    expect(stepFor(raw, 'medium')).toBe(10);
  });
});

describe('fb_spotdiff staff picture pair', () => {
  const cfg = configFor(D.easy);
  const assets = { spotdiff_original: 'a.webp', spotdiff_edited: 'b.webp', spotdiff_spots: JSON.stringify([{ x: 0.5, y: 0.5 }, { x: 0, y: 0 }, { x: 2, y: 0 }, null]) };
  it('needs all three slots and valid points', () => {
    expect(staffPair({ gameAssets: assets }, cfg)).toEqual({ original: 'a.webp', edited: 'b.webp', points: [{ x: 0.5, y: 0.5 }, { x: 0, y: 0 }] });
    expect(staffPair({ gameAssets: { ...assets, spotdiff_spots: 'nope' } }, cfg)).toBeNull();
    expect(staffPair({ gameAssets: { ...assets, spotdiff_spots: '[]' } }, cfg)).toBeNull();
    expect(staffPair({ gameAssets: { spotdiff_original: 'a.webp' } }, cfg)).toBeNull();
    expect(staffPair({}, cfg)).toBeNull();
  });
  it('uses at most `differences` points', () => {
    const many = JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ x: i / 10, y: 0.5 })));
    expect(staffPair({ gameAssets: { ...assets, spotdiff_spots: many } }, cfg)!.points).toHaveLength(6);
  });
  it('maps picture points through object-fit: cover', () => {
    // 1200 × 800 picture in a 360 × 300 frame: scale 0.375, 450 × 300, 45 px cut off each side
    expect(coverPoint({ x: 0.5, y: 0.5 }, { w: 1200, h: 800 }, F)).toEqual({ x: 0.5, y: 0.5 });
    const p = coverPoint({ x: 0.1, y: 0 }, { w: 1200, h: 800 }, F);
    expect(p.x).toBeCloseTo((0.1 * 450 - 45) / 360);
    expect(p.y).toBeCloseTo(0);
    const sc = staffScene(staffPair({ gameAssets: assets }, cfg)!, { w: 1200, h: 800 }, F);
    expect(sc.spots).toHaveLength(2);
    expect(sc.original).toBe('a.webp');
    expect(sc.spots.every((s) => s.img === null)).toBe(true);
  });
});

describe('fb_spotdiff design preset', () => {
  it('2 of 5 found, bee / butterfly / leaf as in the design', () => {
    const d = designScene();
    expect(d.scene.spots).toHaveLength(5);
    expect(d.st.found).toEqual([0, 1]);
    expect(d.scene.spots.slice(0, 3).map((s) => s.img)).toEqual(['bee', 'bfly_blue', 'leaf']);
    expect(d.rings.map((r) => [r.w, r.h])).toEqual([
      [64, 64],
      [70, 50],
    ]);
  });
});
