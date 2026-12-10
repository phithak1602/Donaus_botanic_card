import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, computeStep, type Mode, type RawResult } from '@bcq/shared';
import {
  BASE_ZOOM,
  MAX_ZOOM,
  HIT_R,
  baseXform,
  clampXform,
  configFor,
  counts,
  designScene,
  emptyState,
  hintItem,
  hitTest,
  isComplete,
  makeScene,
  panBy,
  quotas,
  resultOf,
  scoreOf,
  tap,
  toScreen,
  zoomAt,
} from './logic';

const D = DEFAULT_SETTINGS.difficulty.fb_rainforest;
const stepFor = (raw: RawResult, mode: Mode) => computeStep('fb_rainforest', raw, mode, DEFAULT_SETTINGS);
const F = { w: 364, h: 527 };

describe('fb_rainforest config + scene', () => {
  it('reads the 3 modes from settings', () => {
    expect(configFor(D.easy)).toEqual({ seconds: 120, items: 10, hints: true, decoys: 0 });
    expect(configFor(D.medium)).toEqual({ seconds: 90, items: 10, hints: false, decoys: 0 });
    const h = configFor(D.hard);
    expect([h.seconds, h.items, h.hints]).toEqual([75, 10, false]);
    expect(h.decoys).toBeGreaterThan(0);
  });
  it('deals 10 items as ดอก 3 ใบ 3 ผล 2 กาบ 2', () => {
    expect(quotas(10)).toEqual({ flower: 3, leaf: 3, fruit: 2, bract: 2 });
  });
  it('places items seeded, inside the visible picture, apart from each other', () => {
    const cfg = configFor(D.hard);
    const a = makeScene(cfg, 42);
    expect(makeScene(cfg, 42)).toEqual(a);
    expect(makeScene(cfg, 43)).not.toEqual(a);
    expect(a.items.filter((i) => !i.decoy)).toHaveLength(10);
    expect(a.items.filter((i) => i.decoy)).toHaveLength(cfg.decoys);
    const t = baseXform(F);
    for (const it of a.items) {
      const p = toScreen(it, t, F);
      expect(p.x).toBeGreaterThan(HIT_R);
      expect(p.x).toBeLessThan(F.w - HIT_R);
      expect(p.y).toBeGreaterThan(HIT_R);
      expect(p.y).toBeLessThan(F.h - HIT_R);
    }
    for (const i of a.items)
      for (const j of a.items) if (i.id < j.id) expect(Math.hypot((i.x - j.x) * F.w, (i.y - j.y) * F.h)).toBeGreaterThan(2 * HIT_R * BASE_ZOOM);
  });
});

describe('fb_rainforest pan / zoom', () => {
  it('starts at the design zoom, centred', () => {
    expect(baseXform(F)).toEqual({ s: BASE_ZOOM, tx: (F.w - F.w * BASE_ZOOM) / 2, ty: (F.h - F.h * BASE_ZOOM) / 2 });
  });
  it('zooms around the finger and keeps the picture covering the frame', () => {
    const t = baseXform(F);
    const z = zoomAt(t, 2, 100, 200, F);
    expect(z.s).toBeCloseTo(2.3);
    // the picture point under the finger stays there
    expect((100 - t.tx) / t.s).toBeCloseTo((100 - z.tx) / z.s);
    expect(zoomAt(t, 100, 0, 0, F).s).toBe(MAX_ZOOM);
    const back = zoomAt(t, 0.1, 0, 0, F);
    expect(back.s).toBe(t.s);
    expect(back.tx).toBeCloseTo(t.tx);
    expect(back.ty).toBeCloseTo(t.ty);
    const far = panBy(z, 10000, -10000, F);
    expect(far.tx).toBe(0);
    expect(far.ty).toBeCloseTo(F.h - F.h * z.s);
    expect(clampXform({ s: 1, tx: 5, ty: 5 }, F).s).toBe(BASE_ZOOM);
  });
});

describe('fb_rainforest taps', () => {
  it('hit-tests at any zoom, misses count, found items cannot be found twice', () => {
    const cfg = configFor(D.medium);
    const sc = makeScene(cfg, 7);
    const it = sc.items[0];
    for (const t of [baseXform(F), zoomAt(baseXform(F), 2, 150, 150, F)]) {
      const p = toScreen(it, t, F);
      expect(hitTest(sc, emptyState(), p.x + HIT_R * t.s - 1, p.y, t, F)?.id).toBe(it.id);
    }
    let st = emptyState();
    const t = baseXform(F);
    const p = toScreen(it, t, F);
    st = tap(st, hitTest(sc, st, p.x, p.y, t, F)).st;
    expect(st.found).toEqual([it.id]);
    expect(hitTest(sc, st, p.x, p.y, t, F)?.id).not.toBe(it.id);
    const r = tap(st, null);
    expect(r.outcome).toBe('miss');
    expect(r.st.misses).toBe(1);
    expect(scoreOf(r.st)).toBe(1);
  });
  it('decoys subtract (never below 0); counts per kind; hint = an item not found yet', () => {
    const cfg = configFor(D.hard);
    const sc = makeScene(cfg, 9);
    let st = emptyState();
    const decoy = sc.items.find((i) => i.decoy)!;
    st = tap(st, decoy).st;
    expect(scoreOf(st)).toBe(0);
    for (const it of sc.items.filter((i) => !i.decoy)) {
      expect(hintItem(sc, st)?.id).toBe(it.id);
      st = tap(st, it).st;
    }
    expect(hintItem(sc, st)).toBeNull();
    expect(isComplete(st, cfg)).toBe(true);
    expect(counts(sc, st)).toEqual({ flower: { n: 3, total: 3 }, leaf: { n: 3, total: 3 }, fruit: { n: 2, total: 2 }, bract: { n: 2, total: 2 } });
    const raw = resultOf(st, cfg, 40000.6, false, {});
    expect(raw).toMatchObject({ rawScore: 9, durationMs: 40001, extra: { items: 10, found: 10, decoy_hits: 1, misses: 0, time_up: 0 } });
    expect(stepFor(raw, 'hard')).toBe(9);
  });
  it('step = items found through the shared rule', () => {
    const cfg = configFor(D.easy);
    const sc = makeScene(cfg, 1);
    let st = emptyState();
    for (const it of sc.items.slice(0, 4)) st = tap(st, it).st;
    expect(stepFor(resultOf(st, cfg, 120000, true, {}), 'easy')).toBe(4);
  });
});

describe('fb_rainforest design preset', () => {
  it('6/10: ดอก 2/3 ใบ 3/3 ผล 1/2 กาบ 0/2, two rings on screen where the design has them', () => {
    const { scene, st } = designScene(F);
    expect(scoreOf(st)).toBe(6);
    expect(counts(scene, st)).toEqual({ flower: { n: 2, total: 3 }, leaf: { n: 3, total: 3 }, fruit: { n: 1, total: 2 }, bract: { n: 0, total: 2 } });
    const t = baseXform(F);
    const onScreen = st.found.map((id) => toScreen(scene.items[id], t, F)).filter((p) => p.x > 0 && p.x < F.w);
    expect(onScreen.map((p) => [Math.round(p.x), Math.round(p.y)])).toEqual([[105, 125], [265, 295]]);
  });
});
