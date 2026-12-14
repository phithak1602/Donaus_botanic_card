import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep, type Mode, type RawResult } from '@bcq/shared';
import {
  CATEGORY,
  DESIGN_VP,
  configFor,
  designLayout,
  emptyState,
  hitTest,
  isComplete,
  makeLayout,
  objectSpot,
  project,
  resultOf,
  scoreOf,
  tapObject,
  unproject,
  visibleObjects,
  PITCH_MAX,
  PITCH_MIN,
  type PieceType,
} from './logic';
import { angleDiff } from '../_shared/gyro';

const D = DEFAULT_SETTINGS.difficulty.rainforest_ar;
const stepFor = (raw: RawResult, mode: Mode) => computeStep('rainforest_ar', raw, mode, DEFAULT_SETTINGS);

describe('rainforest_ar config', () => {
  it('reads the 3 modes from settings', () => {
    const e = configFor(D.easy), m = configFor(D.medium), h = configFor(D.hard);
    expect([e.seconds, m.seconds, h.seconds]).toEqual([120, 90, 90]);
    expect([e.pieces, m.pieces, h.pieces]).toEqual([10, 10, 10]);
    expect(e.size).toBeGreaterThan(m.size);
    expect(m.size).toBeGreaterThan(h.size);
    expect(e.lifeMs).toBeGreaterThan(m.lifeMs); // "ลอยนาน"
    expect([e.decoys, m.decoys]).toEqual([0, 0]);
    expect(h.decoys).toBeGreaterThan(0);
  });
  it('accepts numbers from settings', () => {
    expect(configFor({ decoys: 2, float_s: 0, piece_px: 70 })).toMatchObject({ decoys: 2, lifeMs: 0, size: 70 });
  });
});

describe('rainforest_ar layout', () => {
  it('places pieces 3/3/2/2 by plant and decoys, all around the player, seeded', () => {
    const cfg = configFor(D.hard);
    const a = makeLayout(cfg, 7), b = makeLayout(cfg, 7), c = makeLayout(cfg, 8);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    const pieces = a.objects.filter((o) => !o.decoy);
    expect(pieces).toHaveLength(10);
    expect(a.objects.filter((o) => o.decoy)).toHaveLength(cfg.decoys);
    const per = (k: PieceType) => pieces.filter((o) => o.kind === k).length;
    expect([per('joey_leaf'), per('banana_flower'), per('kerri_fruit'), per('golden_leaf')]).toEqual([3, 3, 2, 2]);
    // sectors cover the full circle
    const centers = a.objects.map((o) => o.center).sort((x, y) => x - y);
    const gaps = centers.map((v, i) => (i ? v - centers[i - 1] : v + 360 - centers[centers.length - 1]));
    gaps.forEach((g) => expect(g).toBeCloseTo(360 / a.objects.length, 6));
  });
  it('spots stay inside the sector and pitch range, never overlap, and move after lifeMs', () => {
    const cfg = configFor(D.medium);
    const L = makeLayout(cfg, 99);
    for (const t of [0, 5000, 13000, 40000]) {
      const spots = L.objects.map((o) => ({ o, s: objectSpot(L, o, t) }));
      for (const { o, s } of spots) {
        expect(Math.abs(angleDiff(s.yaw, o.center))).toBeLessThanOrEqual(o.spread + 1e-9);
        expect(s.pitch).toBeGreaterThanOrEqual(PITCH_MIN);
        expect(s.pitch).toBeLessThanOrEqual(PITCH_MAX);
      }
      for (let i = 0; i < spots.length; i++)
        for (let j = i + 1; j < spots.length; j++) {
          const dy = Math.abs(angleDiff(spots[i].s.yaw, spots[j].s.yaw));
          expect(dy * 9).toBeGreaterThanOrEqual(cfg.size); // ≥ one piece apart even at 9 px/°
        }
    }
    const o = L.objects[0];
    expect(objectSpot(L, o, 0)).toEqual(objectSpot(L, o, (L.lifeMs - o.phaseMs) - 1));
    expect(objectSpot(L, o, 0)).not.toEqual(objectSpot(L, o, L.lifeMs * 3));
  });
});

describe('rainforest_ar view', () => {
  const vp = { w: 390, h: 844 };
  it('projects and unprojects', () => {
    const view = { yaw: 350, pitch: 10 };
    const s = { yaw: 5, pitch: 20 };
    const p = project(s, view, vp);
    expect(p.x).toBeGreaterThan(vp.w / 2); // 15° to the right across 0°
    expect(p.y).toBeLessThan(vp.h / 2);
    const back = unproject(p.x, p.y, view, vp);
    expect(back.yaw).toBeCloseTo(5, 6);
    expect(back.pitch).toBeCloseTo(20, 6);
  });
  it('shows only what is in front, and hit-tests taps', () => {
    const cfg = configFor(D.medium);
    const L = makeLayout(cfg, 3);
    const o = L.objects[0];
    const spot = objectSpot(L, o, 0);
    const vis = visibleObjects(L, emptyState(), spot, vp, cfg.size, 0);
    expect(vis.map((v) => v.o.id)).toContain(o.id);
    const behind = visibleObjects(L, emptyState(), { yaw: spot.yaw + 180, pitch: spot.pitch }, vp, cfg.size, 0);
    expect(behind.map((v) => v.o.id)).not.toContain(o.id);
    const me = vis.find((v) => v.o.id === o.id)!;
    expect(hitTest(vis, me.x + cfg.size / 2 - 2, me.y, cfg.size)?.id).toBe(o.id);
    expect(hitTest(vis, me.x + cfg.size, me.y + cfg.size, cfg.size)).toBeNull();
    // once taken it is gone
    const st = tapObject(emptyState(), L, o.id).st;
    expect(visibleObjects(L, st, spot, vp, cfg.size, 0).map((v) => v.o.id)).not.toContain(o.id);
  });
});

describe('rainforest_ar scoring', () => {
  it('counts pieces by category, decoys subtract, never below 0, tapping twice does nothing', () => {
    const cfg = configFor(D.hard);
    const L = makeLayout(cfg, 11);
    const decoys = L.objects.filter((o) => o.decoy);
    let st = emptyState();
    st = tapObject(st, L, decoys[0].id).st;
    expect(scoreOf(st)).toBe(0);
    const pieces = L.objects.filter((o) => !o.decoy);
    for (const p of pieces) st = tapObject(st, L, p.id).st;
    expect(tapObject(st, L, pieces[0].id).outcome).toBe('none');
    expect(st.collected).toBe(10);
    expect(st.counts).toEqual({ leaf: 5, flower: 3, fruit: 2 });
    expect(isComplete(st, cfg)).toBe(true);
    expect(scoreOf(st)).toBe(9);
    const raw = resultOf(st, cfg, 61234.4, false, { taps: 11 });
    expect(raw).toMatchObject({ rawScore: 9, durationMs: 61234, extra: { pieces: 10, collected: 10, decoy_hits: 1, time_up: 0 } });
  });
  it('step = pieces collected through the shared rule', () => {
    const cfg = configFor(D.medium);
    const L = makeLayout(cfg, 5);
    let st = emptyState();
    for (const p of L.objects.slice(0, 7)) st = tapObject(st, L, p.id).st;
    expect(stepFor(resultOf(st, cfg, 90000, true, {}), 'medium')).toBe(7);
    for (const p of L.objects) st = tapObject(st, L, p.id).st;
    expect(stepFor(resultOf(st, cfg, 50000, false, {}), 'medium')).toBe(10);
  });
});

describe('rainforest_ar design preset', () => {
  it('reproduces the design: 6 / 10 with 3 leaves, 2 flowers, 1 fruit and 4 pieces on screen', () => {
    const { layout, st } = designLayout();
    expect(scoreOf(st)).toBe(6);
    expect(st.counts).toEqual({ leaf: 3, flower: 2, fruit: 1 });
    const vis = visibleObjects(layout, st, { yaw: 0, pitch: 0 }, DESIGN_VP, 84, 0);
    expect(vis.map((v) => [Math.round(v.x - 42), Math.round(v.y - 42)])).toEqual([[34, 220], [260, 250], [60, 530], [270, 560]]);
    expect(vis.map((v) => CATEGORY[v.o.kind as PieceType])).toEqual(['leaf', 'flower', 'fruit', 'leaf']);
  });
});
