import { describe, expect, it } from 'vitest';
import { computeStep, DEFAULT_SETTINGS, type Mode } from '@bcq/shared';
import {
  applyHit,
  bugPos,
  fallPos,
  flightBand,
  hitTest,
  isGood,
  lidOpen,
  makeSchedule,
  mouth,
  multiplier,
  START,
  SPRITE,
  HIT_RADIUS,
  tuning,
  type Bug,
  type Score,
} from './logic';

const F = { w: 364, h: 674 };
const D = DEFAULT_SETTINGS.difficulty.pitcher as Record<string, Record<string, number | string | boolean | null>>;
const stepOf = (rawScore: number, mode: Mode) => computeStep('pitcher', { rawScore, durationMs: 60000 }, mode, DEFAULT_SETTINGS);

const centre = (b: Bug, t: number) => {
  const p = bugPos(b, t, F)!;
  return { x: p.x + SPRITE / 2, y: p.y + SPRITE / 2 };
};

describe('pitcher tuning (settings → numbers)', () => {
  it('maps the seed difficulty words', () => {
    const e = tuning(D.easy), m = tuning(D.medium), h = tuning(D.hard);
    expect([e.seconds, m.seconds, h.seconds]).toEqual([75, 60, 60]);
    expect(e.speed).toBeLessThan(m.speed);
    expect(m.speed).toBeLessThan(h.speed);
    expect(e.badRatio).toBe(0);
    expect(m.badRatio).toBeGreaterThan(0);
    expect(h.badRatio).toBeGreaterThan(m.badRatio);
    expect([e.lid, m.lid, h.lid]).toEqual([false, false, true]);
  });
  it('accepts numeric overrides from settings', () => {
    const t = tuning({ seconds: 30, bug_speed: 200, bees: 0.5, points_per_bug: 7, combo_max: 3, bad_penalty: 20, lid: true, lid_open_ms: 1000, lid_closed_ms: 500 });
    expect(t).toMatchObject({ seconds: 30, speed: 200, badRatio: 0.5, pointsPerBug: 7, comboMax: 3, badPenalty: 20, lid: true, lidOpenMs: 1000, lidClosedMs: 500 });
  });
  it('falls back to safe defaults for missing / unknown values', () => {
    const t = tuning({});
    expect(t.seconds).toBe(60);
    expect(t.badRatio).toBe(0);
    expect(t.lid).toBe(false);
    expect(tuning({ bug_speed: 'warp', bees: 'lots' }).speed).toBe(tuning({ bug_speed: 'normal' }).speed);
  });
});

describe('pitcher schedule', () => {
  it('is deterministic for a seed and differs between seeds', () => {
    expect(makeSchedule(D.medium, 7, F)).toEqual(makeSchedule(D.medium, 7, F));
    expect(makeSchedule(D.medium, 7, F)).not.toEqual(makeSchedule(D.medium, 8, F));
  });

  it.each(['easy', 'medium', 'hard'])('%s: spawns across the whole game, in order, inside the flight band', (mode) => {
    const tu = tuning(D[mode]);
    const band = flightBand(F);
    for (let seed = 1; seed <= 20; seed++) {
      const bugs = makeSchedule(D[mode], seed, F);
      expect(bugs.length).toBeGreaterThan(tu.seconds * 0.6); // a steady stream: > 0.6 bug per second
      for (let i = 1; i < bugs.length; i++) expect(bugs[i].spawnAt).toBeGreaterThan(bugs[i - 1].spawnAt);
      expect(bugs.at(-1)!.spawnAt).toBeLessThan(tu.seconds * 1000);
      for (const b of bugs) {
        expect(b.y0 - b.amp).toBeGreaterThanOrEqual(band.top - 1e-9);
        expect(b.y0 + b.amp).toBeLessThanOrEqual(band.bottom + 1e-9);
      }
    }
  });

  it('easy has no bees or butterflies; hard has more than medium; never two in a row', () => {
    const share = (mode: string) => {
      let bad = 0, all = 0;
      for (let seed = 1; seed <= 30; seed++) {
        const bugs = makeSchedule(D[mode], seed, F);
        bugs.forEach((b, i) => {
          if (!isGood(b.kind)) {
            bad++;
            if (i > 0) expect(isGood(bugs[i - 1].kind)).toBe(true);
          }
        });
        all += bugs.length;
      }
      return bad / all;
    };
    expect(share('easy')).toBe(0);
    const m = share('medium'), h = share('hard');
    expect(m).toBeGreaterThan(0.12);
    expect(m).toBeLessThan(0.28);
    expect(h).toBeGreaterThan(m);
    expect(h).toBeLessThan(0.45);
  });

  it('insects get faster over the game', () => {
    const bugs = makeSchedule(D.medium, 3, F);
    const avg = (xs: Bug[]) => xs.reduce((a, b) => a + b.speed, 0) / xs.length;
    const n = Math.floor(bugs.length / 4);
    expect(avg(bugs.slice(-n))).toBeGreaterThan(avg(bugs.slice(0, n)) * 1.3);
  });

  it('hard flies faster than easy', () => {
    const avg = (m: string) => {
      const bugs = makeSchedule(D[m], 5, F);
      return bugs.reduce((a, b) => a + b.speed, 0) / bugs.length;
    };
    expect(avg('hard')).toBeGreaterThan(avg('easy') * 1.4);
  });
});

describe('pitcher flight and hit testing', () => {
  const b: Bug = { id: 0, kind: 'fly', spawnAt: 1000, dir: 1, y0: 200, amp: 20, freq: 0.5, phase: 0, speed: 100, life: ((F.w + SPRITE) / 100) * 1000 };

  it('enters off screen, crosses the field and leaves', () => {
    expect(bugPos(b, 999, F)).toBeNull();
    expect(bugPos(b, 1000, F)).toEqual({ x: -SPRITE, y: 200 });
    expect(bugPos(b, 3000, F)!.x).toBeCloseTo(-SPRITE + 200);
    expect(bugPos(b, 1000 + b.life, F)!.x).toBeCloseTo(F.w);
    expect(bugPos(b, 1001 + b.life, F)).toBeNull();
    const left = { ...b, dir: -1 as const };
    expect(bugPos(left, 1000, F)!.x).toBe(F.w);
    expect(bugPos(left, 2000, F)!.x).toBeCloseTo(F.w - 100);
  });

  it('wobbles within ±amp', () => {
    for (let t = 1000; t < 1000 + b.life; t += 37) {
      const y = bugPos(b, t, F)!.y;
      expect(Math.abs(y - b.y0)).toBeLessThanOrEqual(b.amp + 1e-9);
    }
  });

  it('a tap within HIT_RADIUS of the centre hits; outside misses; knocked bugs are ignored', () => {
    const c = centre(b, 3000);
    expect(hitTest([b], 3000, F, c.x, c.y)?.id).toBe(0);
    expect(hitTest([b], 3000, F, c.x + HIT_RADIUS - 1, c.y)?.id).toBe(0);
    expect(hitTest([b], 3000, F, c.x + HIT_RADIUS + 1, c.y)).toBeNull();
    expect(hitTest([b], 3000, F, c.x, c.y, new Set([0]))).toBeNull();
    expect(hitTest([b], 500, F, c.x, c.y)).toBeNull();
  });

  it('hit area is at least 44 px wide (docs/09)', () => {
    expect(HIT_RADIUS * 2).toBeGreaterThanOrEqual(44);
  });

  it('picks the closest bug when two overlap', () => {
    const bee: Bug = { ...b, id: 1, kind: 'bee', y0: 230 };
    const c = centre(b, 3000);
    expect(hitTest([b, bee], 3000, F, c.x, c.y + 4)?.id).toBe(0);
    expect(hitTest([b, bee], 3000, F, c.x, c.y + 26)?.id).toBe(1);
  });

  it('every scheduled bug can be hit at its own centre while on screen', () => {
    const bugs = makeSchedule(D.hard, 11, F);
    for (const x of bugs.slice(0, 40)) {
      const t = x.spawnAt + x.life / 2;
      const c = centre(x, t);
      const hit = hitTest(bugs, t, F, c.x, c.y);
      expect(hit).not.toBeNull();
      const hc = centre(hit!, t);
      // the bug itself, or another one whose centre is exactly as close (overlapping sprites)
      expect(hit!.id === x.id || Math.hypot(hc.x - c.x, hc.y - c.y) === 0).toBe(true);
    }
  });
});

describe('pitcher lid (hard)', () => {
  it('is always open without lid', () => {
    const tu = tuning(D.medium);
    for (let t = 0; t < 60000; t += 250) expect(lidOpen(tu, t)).toBe(true);
  });
  it('opens and closes in a rhythm with lid', () => {
    const tu = tuning(D.hard);
    expect(lidOpen(tu, 0)).toBe(true);
    expect(lidOpen(tu, tu.lidOpenMs - 1)).toBe(true);
    expect(lidOpen(tu, tu.lidOpenMs)).toBe(false);
    expect(lidOpen(tu, tu.lidOpenMs + tu.lidClosedMs - 1)).toBe(false);
    expect(lidOpen(tu, tu.lidOpenMs + tu.lidClosedMs)).toBe(true);
    let open = 0;
    for (let t = 0; t < 60000; t += 10) open += lidOpen(tu, t) ? 1 : 0;
    expect(open / 6000).toBeCloseTo(tu.lidOpenMs / (tu.lidOpenMs + tu.lidClosedMs), 1);
  });
});

describe('pitcher scoring', () => {
  const tu = tuning(D.medium);
  const run = (seq: ('ant' | 'fly' | 'bee' | 'bfly_blue')[], open = true) =>
    seq.reduce<{ s: Score; deltas: number[] }>(
      (a, k) => {
        const r = applyHit(a.s, k, open, tu);
        return { s: r.s, deltas: [...a.deltas, r.delta] };
      },
      { s: START, deltas: [] },
    );

  it('combo multiplier rises every comboEvery hits and caps at comboMax', () => {
    expect([1, 2, 3, 4, 6, 7, 10, 13, 100].map((n) => multiplier(tu, n))).toEqual([1, 1, 1, 2, 2, 3, 4, 5, 5]);
    expect(multiplier(tu, 0)).toBe(1);
  });

  it('good hit = points × combo (design: +40 at combo x4)', () => {
    const { s, deltas } = run(Array(13).fill('fly'));
    expect(deltas).toEqual([10, 10, 10, 20, 20, 20, 30, 30, 30, 40, 40, 40, 50]);
    expect(s).toMatchObject({ score: 350, streak: 13, hits: 13, bad: 0, maxCombo: 5 });
  });

  it('bee / butterfly costs points and cuts the combo; score never below 0', () => {
    const r = run(['fly', 'ant', 'fly', 'fly', 'bee', 'fly']);
    expect(r.deltas).toEqual([10, 10, 10, 20, -50, 10]);
    expect(r.s).toMatchObject({ score: 10, streak: 1, hits: 5, bad: 1, maxCombo: 2 });
    const z = run(['bfly_blue', 'fly']);
    expect(z.deltas).toEqual([0, 10]);
    expect(z.s).toMatchObject({ score: 10, bad: 1 });
  });

  it('lid closed: a knocked bug does not count and keeps the combo; a bee still costs points', () => {
    let s = run(['fly', 'fly', 'fly', 'fly']).s; // streak 4 (x2), score 50
    const blocked = applyHit(s, 'ant', false, tu);
    expect(blocked.outcome).toBe('blocked');
    expect(blocked.delta).toBe(0);
    expect(blocked.s).toMatchObject({ score: 50, streak: 4, hits: 4, blocked: 1 });
    s = blocked.s;
    expect(applyHit(s, 'fly', true, tu).delta).toBe(20);
    expect(applyHit(s, 'bee', false, tu)).toMatchObject({ outcome: 'bad', delta: -50 });
  });

  it('raw score maps to steps through the shared threshold rule', () => {
    expect(stepOf(0, 'medium')).toBe(0);
    expect(stepOf(350, 'medium')).toBe(1);
    expect(stepOf(2000, 'hard')).toBe(10);
  });

  it('a perfect player reaches step 10 in every mode; hitting ~half the good bugs lands mid-table', () => {
    for (const mode of ['easy', 'medium', 'hard'] as const) {
      const t = tuning(D[mode]);
      const bugs = makeSchedule(D[mode], 99, F).filter((b) => isGood(b.kind));
      let all = START, half = START;
      bugs.forEach((b, i) => {
        all = applyHit(all, b.kind, true, t).s;
        if (i % 2 === 0) half = applyHit(half, b.kind, true, t).s;
      });
      const step = (s: Score) => stepOf(s.score, mode);
      expect(step(all)).toBe(10);
      expect(step(half)).toBeGreaterThanOrEqual(3);
      expect(step(half)).toBeLessThanOrEqual(9);
    }
  });
});

describe('pitcher fall into the pot', () => {
  const from = { x: 40, y: 100 };
  it('starts where the bug was hit and ends in the mouth', () => {
    const m = mouth(F);
    expect(fallPos(from, F, 0)).toMatchObject({ x: 40, y: 100, opacity: 1 });
    const end = fallPos(from, F, 10_000);
    expect(end.x).toBeCloseTo(m.x - SPRITE / 2);
    expect(end.y).toBeCloseTo(m.y - SPRITE / 2);
    expect(end.opacity).toBeCloseTo(0);
  });
  it('blocked: bounces off the lid and fades beside the pot', () => {
    const m = mouth(F);
    const end = fallPos(from, F, 10_000, true);
    expect(end.opacity).toBeCloseTo(0);
    expect(Math.abs(end.x - (m.x - SPRITE / 2))).toBeGreaterThan(50);
  });
});
