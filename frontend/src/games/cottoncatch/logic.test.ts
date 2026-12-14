import { describe, expect, it } from 'vitest';
import { computeStep, DEFAULT_SETTINGS, type Mode } from '@bcq/shared';
import {
  activeEvent,
  applyCatch,
  applyMiss,
  basketWidth,
  catchY,
  crossAt,
  endSwarm,
  isCaught,
  itemPos,
  makeSchedule,
  multiplier,
  start,
  SPRITE,
  tuning,
  upcomingEvent,
  type GameEvent,
} from './logic';

const F = { w: 364, h: 600 };
const D = DEFAULT_SETTINGS.difficulty.cottoncatch as Record<Mode, Record<string, number | string | boolean | null>>;
const MODES: Mode[] = ['easy', 'medium', 'hard'];
const stepOf = (rawScore: number, mode: Mode) =>
  computeStep('cottoncatch', { rawScore, durationMs: 60000 }, mode, DEFAULT_SETTINGS);

describe('tuning', () => {
  it('reads the three modes from the seed settings', () => {
    const e = tuning(D.easy);
    const m = tuning(D.medium);
    const h = tuning(D.hard);
    expect(e.events.every).toBe(0);
    expect(m.events.every).toBeGreaterThan(h.events.every);
    expect(h.events.every).toBeGreaterThan(0);
    expect(e.speed).toBeLessThan(m.speed);
    expect(m.speed).toBeLessThan(h.speed);
    expect(e.wormRatio).toBeLessThan(h.wormRatio);
    expect(e.lives).toBeGreaterThanOrEqual(m.lives);
  });

  it('falls back to medium words and numbers for unknown or missing values', () => {
    const t = tuning({ fall_speed: 'warp', worms: 'lots', events: 'party' });
    const m = tuning({ fall_speed: 'normal', worms: 'some', events: 'some' });
    expect(t.speed).toBe(m.speed);
    expect(t.wormRatio).toBe(m.wormRatio);
    expect(t.events.every).toBe(m.events.every);
    expect(t.seconds).toBe(60);
  });

  it('lets settings override any number', () => {
    const t = tuning({ seconds: 45, speed_px_s: 300, worm_ratio: 0.5, lives: 4, event_every_ms: 7000 });
    expect(t.seconds).toBe(45);
    expect(t.speed).toBe(300);
    expect(t.wormRatio).toBe(0.5);
    expect(t.lives).toBe(4);
    expect(t.events.every).toBe(7000);
  });
});

describe('events', () => {
  it('easy has no events at all', () => {
    expect(makeSchedule(D.easy, 1, F).events).toEqual([]);
  });

  for (const mode of ['medium', 'hard'] as Mode[]) {
    it(`${mode}: events stay inside the game, never overlap and never repeat back to back`, () => {
      const tu = tuning(D[mode]);
      const total = tu.seconds * 1000;
      for (let seed = 1; seed <= 30; seed++) {
        const { events } = makeSchedule(D[mode], seed, F);
        expect(events.length).toBeGreaterThan(0);
        events.forEach((e, i) => {
          expect(e.at).toBeGreaterThanOrEqual(8000);
          expect(e.until).toBeLessThanOrEqual(total - 5000);
          expect(e.until).toBeGreaterThan(e.at);
          if (i > 0) {
            expect(e.at).toBeGreaterThanOrEqual(events[i - 1].until + 3000);
            expect(e.kind).not.toBe(events[i - 1].kind);
          }
        });
      }
    });
  }

  it('hard has more events than medium on average', () => {
    const count = (mode: Mode) =>
      Array.from({ length: 20 }, (_, i) => makeSchedule(D[mode], i + 1, F).events.length).reduce((a, b) => a + b, 0);
    expect(count('hard')).toBeGreaterThan(count('medium'));
  });

  it('finds the active event and the one about to start', () => {
    const ev: GameEvent[] = [{ kind: 'double', at: 10000, until: 15000, dir: 1 }];
    expect(activeEvent(ev, 9999)).toBeNull();
    expect(activeEvent(ev, 10000)?.kind).toBe('double');
    expect(activeEvent(ev, 15000)).toBeNull();
    expect(upcomingEvent(ev, 8600, 1500)?.kind).toBe('double');
    expect(upcomingEvent(ev, 8400, 1500)).toBeNull();
    expect(upcomingEvent(ev, 10000, 1500)).toBeNull();
  });
});

describe('schedule', () => {
  it('is the same for the same seed and different for another seed', () => {
    expect(makeSchedule(D.medium, 7, F)).toEqual(makeSchedule(D.medium, 7, F));
    expect(makeSchedule(D.medium, 7, F)).not.toEqual(makeSchedule(D.medium, 8, F));
  });

  it('spawns only worms during a swarm and only puffs during a burst', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { items, events } = makeSchedule(D.hard, seed, F);
      for (const e of events) {
        const inside = items.filter((it) => it.spawnAt >= e.at && it.spawnAt < e.until);
        if (e.kind === 'swarm') inside.forEach((it) => expect(it.kind).toBe('worm'));
        if (e.kind === 'burst') inside.forEach((it) => expect(it.kind).toBe('puff'));
        if (e.kind === 'wind') inside.forEach((it) => expect(Math.sign(it.drift)).toBe(e.dir));
      }
    }
  });

  it('keeps every item inside the field sideways', () => {
    for (const mode of MODES) {
      const { items } = makeSchedule(D[mode], 3, F);
      for (const it of items)
        for (let k = 0; k <= 1; k += 0.25) {
          const p = itemPos(it, crossAt(it, F) * k + it.spawnAt * (1 - k), F);
          if (!p) continue;
          expect(p.x).toBeGreaterThanOrEqual(SPRITE / 2);
          expect(p.x).toBeLessThanOrEqual(F.w - SPRITE / 2);
        }
    }
  });

  it('is mostly cotton puffs outside the events', () => {
    const { items, events } = makeSchedule(D.medium, 11, F);
    const plain = items.filter((it) => !activeEvent(events, it.spawnAt));
    const puffs = plain.filter((it) => it.kind === 'puff').length;
    expect(puffs / plain.length).toBeGreaterThan(0.55);
  });

  it('reaches the basket line exactly at crossAt', () => {
    const { items } = makeSchedule(D.medium, 5, F);
    for (const it of items.slice(0, 20)) {
      const p = itemPos(it, crossAt(it, F), F)!;
      expect(p.y).toBeCloseTo(catchY(F), 3);
    }
  });

  it('has no position before it spawns', () => {
    const { items } = makeSchedule(D.medium, 5, F);
    expect(itemPos(items[3], items[3].spawnAt - 1, F)).toBeNull();
  });
});

describe('catching', () => {
  const tu = tuning(D.medium);

  it('counts an item over the basket and misses one beside it', () => {
    expect(isCaught(100, 100, 110)).toBe(true);
    expect(isCaught(150, 100, 110)).toBe(true);
    expect(isCaught(170, 100, 110)).toBe(false);
    expect(isCaught(170, 100, 165)).toBe(true);
  });

  it('makes the basket wider during the big basket event', () => {
    const ev: GameEvent[] = [{ kind: 'big', at: 1000, until: 2000, dir: 1 }];
    expect(basketWidth(ev, 500)).toBeLessThan(basketWidth(ev, 1500));
  });

  it('builds a combo on puffs in a row', () => {
    let s = start(tu);
    const deltas: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = applyCatch(s, 'puff', null, tu);
      s = r.s;
      deltas.push(r.delta);
    }
    expect(deltas).toEqual([10, 10, 10, 20, 20, 20, 30]);
    expect(s.caught).toBe(7);
    expect(s.maxCombo).toBe(3);
  });

  it('doubles puffs during the double event', () => {
    const r = applyCatch(start(tu), 'puff', 'double', tu);
    expect(r.delta).toBe(20);
  });

  it('takes a heart for a worm outside a swarm', () => {
    const s0 = applyCatch(start(tu), 'puff', null, tu).s;
    const r = applyCatch(s0, 'worm', null, tu);
    expect(r.outcome).toBe('worm');
    expect(r.s.lives).toBe(tu.lives - 1);
    expect(r.s.streak).toBe(0);
    expect(r.s.score).toBe(s0.score);
  });

  it('takes points, not a heart, for a worm in a swarm', () => {
    const s0 = { ...start(tu), score: 100 };
    const r = applyCatch(s0, 'worm', 'swarm', tu);
    expect(r.outcome).toBe('swarm');
    expect(r.s.lives).toBe(tu.lives);
    expect(r.delta).toBe(-tu.swarmPenalty);
    expect(r.s.swarmHits).toBe(1);
    expect(applyCatch({ ...start(tu), score: 5 }, 'worm', 'swarm', tu).s.score).toBe(0);
  });

  it('breaks the combo on a green boll and on a missed puff', () => {
    const s0 = applyCatch(applyCatch(start(tu), 'puff', null, tu).s, 'puff', null, tu).s;
    expect(applyCatch(s0, 'green', null, tu).s.streak).toBe(0);
    expect(applyCatch(s0, 'green', null, tu).s.greens).toBe(1);
    expect(applyMiss(s0, 'puff').streak).toBe(0);
    expect(applyMiss(s0, 'puff').missed).toBe(1);
    expect(applyMiss(s0, 'worm')).toEqual(s0);
  });

  it('gives the dodge bonus only when no worm was caught in the swarm', () => {
    const clean = endSwarm(start(tu), tu);
    expect(clean.delta).toBe(tu.swarmBonus);
    expect(clean.s.dodged).toBe(1);
    const hit = endSwarm({ ...start(tu), swarmHits: 2 }, tu);
    expect(hit.delta).toBe(0);
    expect(hit.s.swarmHits).toBe(0);
  });

  it('caps the multiplier', () => {
    expect(multiplier(tu, 0)).toBe(1);
    expect(multiplier(tu, 100)).toBe(tu.comboMax);
  });
});

describe('step', () => {
  it('maps points to steps 0 to 10 in every mode', () => {
    for (const mode of MODES) {
      expect(stepOf(0, mode)).toBe(0);
      expect(stepOf(100000, mode)).toBe(10);
      expect(stepOf(700, mode)).toBeGreaterThan(stepOf(300, mode));
    }
  });
});
