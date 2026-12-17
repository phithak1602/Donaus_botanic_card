import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../defaults';
import type { GameId, StepRule } from '../types';
import { GAME_IDS, MODES } from '../types';
import {
  CONFIG_TARGETS,
  PARAM_SPECS,
  defaultGameBlock,
  nextBangkokMidnight,
  sameJson,
  specAccepts,
  stationIdOf,
  targetOfStation,
  validateGameConfig,
  withGameConfig,
  type GameConfig,
} from '../rules/gameConfig';

const D = DEFAULT_SETTINGS;
const OPTS: readonly GameId[] = ['fb_spotdiff', 'fb_quiz'];

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

const base: GameConfig = {
  game: 'leafseeker',
  fallback_game: 'fb_spotdiff',
  difficulty: { leafseeker: D.difficulty.leafseeker, fb_spotdiff: D.difficulty.fb_spotdiff },
  step_rules: { leafseeker: D.step_rules.leafseeker, fb_spotdiff: D.step_rules.fb_spotdiff },
};

function edited(mutate: (c: GameConfig) => void): GameConfig {
  const c = clone(base);
  mutate(c);
  return c;
}

describe('targets', () => {
  it('maps stations and explorer', () => {
    expect(CONFIG_TARGETS).toHaveLength(11);
    expect(stationIdOf('station-3')).toBe(3);
    expect(stationIdOf('explorer')).toBeNull();
    expect(targetOfStation(10)).toBe('station-10');
  });
});

describe('PARAM_SPECS', () => {
  it('every seed value of every game is inside its spec', () => {
    for (const [game, modes] of Object.entries(D.difficulty))
      for (const p of Object.values(modes))
        for (const [k, v] of Object.entries(p))
          expect(specAccepts(game as GameId, k, v), `${game}.${k}=${String(v)}`).toBe(true);
  });
  it('every seed param has a spec entry', () => {
    for (const game of GAME_IDS) {
      const keys = new Set(PARAM_SPECS[game].map((s) => s.key));
      for (const p of Object.values(D.difficulty[game]))
        for (const k of Object.keys(p)) expect(keys.has(k), `${game}.${k}`).toBe(true);
    }
  });
  it('rejects a value of the wrong type or outside the options', () => {
    expect(specAccepts('leafseeker', 'seconds', '90')).toBe(false);
    expect(specAccepts('pitcher', 'bug_speed', 'warp')).toBe(false);
    expect(specAccepts('leafseeker', 'hint_after_s', null)).toBe(true);
    expect(specAccepts('leafseeker', 'seconds', null)).toBe(false);
  });
});

describe('defaultGameBlock', () => {
  it('reads the seed', () => {
    const b = defaultGameBlock('pitcher');
    expect(b.difficulty).toEqual(D.difficulty.pitcher);
    expect(b.step_rule).toEqual(D.step_rules.pitcher);
  });
});

describe('validateGameConfig', () => {
  it('every seed game block passes validation as a new block', () => {
    const empty: GameConfig = { game: 'pitcher', fallback_game: null, difficulty: {}, step_rules: {} };
    for (const g of GAME_IDS) {
      const blk = defaultGameBlock(g);
      const cfg: GameConfig = {
        game: g,
        fallback_game: null,
        difficulty: { [g]: clone(blk.difficulty) },
        step_rules: { [g]: clone(blk.step_rule) },
      };
      const r = validateGameConfig(cfg, empty, []);
      expect(r.issues, g).toEqual([]);
    }
  });

  it('accepts the base unchanged', () => {
    const r = validateGameConfig(base, base, OPTS);
    expect(r.issues).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it('rejects a changed number below min', () => {
    const cfg = edited((c) => {
      c.difficulty.leafseeker!.easy.seconds = 1;
    });
    const r = validateGameConfig(cfg, base, OPTS);
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0]).toMatchObject({ path: 'difficulty.leafseeker.easy.seconds', code: 'out_of_range' });
  });

  it('rejects a wrong type', () => {
    const cfg = edited((c) => {
      c.difficulty.leafseeker!.easy.seconds = '90';
    });
    expect(validateGameConfig(cfg, base, OPTS).issues[0]).toMatchObject({ code: 'bad_type' });
  });

  it('rejects a missing key that base has', () => {
    const cfg = edited((c) => {
      delete c.difficulty.leafseeker!.easy.seconds;
    });
    expect(validateGameConfig(cfg, base, OPTS).issues[0]).toMatchObject({
      path: 'difficulty.leafseeker.easy.seconds',
      code: 'missing',
    });
  });

  it('grandfathers unchanged out-of-range values', () => {
    const old = edited((c) => {
      c.difficulty.leafseeker!.easy.seconds = 5;
    });
    const same = validateGameConfig(old, old, OPTS);
    expect(same.issues).toEqual([]);
    expect(same.warnings[0]).toMatchObject({ code: 'out_of_range', path: 'difficulty.leafseeker.easy.seconds' });
    const lower = edited((c) => {
      c.difficulty.leafseeker!.easy.seconds = 4;
    });
    expect(validateGameConfig(lower, old, OPTS).issues[0]).toMatchObject({ code: 'out_of_range' });
  });

  it('rejects a change to a locked param', () => {
    const cfg = edited((c) => {
      c.difficulty.leafseeker!.easy.bugs = 12;
    });
    expect(validateGameConfig(cfg, base, OPTS).issues[0]).toMatchObject({
      path: 'difficulty.leafseeker.easy.bugs',
      code: 'locked',
    });
  });

  it('rejects thresholds that are not ascending', () => {
    const b: GameConfig = {
      game: 'pitcher',
      fallback_game: null,
      difficulty: { pitcher: D.difficulty.pitcher },
      step_rules: { pitcher: D.step_rules.pitcher },
    };
    const cfg = clone(b);
    const rule = cfg.step_rules.pitcher as Extract<StepRule, { type: 'thresholds' }>;
    [rule.thresholds.easy[2], rule.thresholds.easy[3]] = [rule.thresholds.easy[3], rule.thresholds.easy[2]];
    const r = validateGameConfig(cfg, b, []);
    expect(r.issues[0]).toMatchObject({ code: 'not_ascending' });
    expect(r.issues[0].path).toContain('step_rules.pitcher.thresholds.easy');
  });

  it('accepts edited ascending thresholds', () => {
    const b: GameConfig = {
      game: 'pitcher',
      fallback_game: null,
      difficulty: { pitcher: D.difficulty.pitcher },
      step_rules: { pitcher: D.step_rules.pitcher },
    };
    const cfg = clone(b);
    const rule = cfg.step_rules.pitcher as Extract<StepRule, { type: 'thresholds' }>;
    rule.thresholds.hard = rule.thresholds.hard.map((n) => n + 50);
    expect(validateGameConfig(cfg, b, []).issues).toEqual([]);
  });

  it('rejects a change to a non-threshold rule', () => {
    const cfg = edited((c) => {
      c.step_rules.leafseeker = { type: 'count', max: 8 };
    });
    expect(validateGameConfig(cfg, base, OPTS).issues[0]).toMatchObject({
      code: 'locked',
      path: 'step_rules.leafseeker',
    });
  });

  it('rejects a count rule the difficulty cannot reach (new block)', () => {
    const noGame: GameConfig = {
      ...base,
      game: 'fb_spotdiff',
      difficulty: { fb_spotdiff: D.difficulty.fb_spotdiff },
      step_rules: { fb_spotdiff: D.step_rules.fb_spotdiff },
    };
    const cfg: GameConfig = clone(base);
    cfg.difficulty.leafseeker = clone(D.difficulty.leafseeker);
    for (const m of MODES) cfg.difficulty.leafseeker![m].bugs = 6;
    cfg.step_rules.leafseeker = { type: 'count', max: 10 };
    const r = validateGameConfig(cfg, noGame, OPTS);
    expect(r.issues.map((i) => i.code)).toContain('unreachable');
  });

  it('flags per_level that cannot reach 10 in a new block', () => {
    const b: GameConfig = {
      game: 'pitcher',
      fallback_game: null,
      difficulty: { pitcher: D.difficulty.pitcher },
      step_rules: { pitcher: D.step_rules.pitcher },
    };
    const cfg: GameConfig = clone(b);
    cfg.game = 'pipes';
    cfg.difficulty = { pipes: clone(D.difficulty.pipes) };
    for (const m of MODES) cfg.difficulty.pipes![m].levels = 3;
    cfg.step_rules = { pipes: { type: 'per_level', per_level: 2 } };
    const r = validateGameConfig(cfg, b, []);
    expect(r.issues.map((i) => i.code)).toContain('unreachable');
  });

  it('downgrades unreachable to a warning when the block is unchanged', () => {
    const bad = clone(base);
    for (const m of MODES) bad.difficulty.leafseeker![m].bugs = 6;
    const r = validateGameConfig(bad, bad, OPTS);
    expect(r.issues).toEqual([]);
    expect(r.warnings.map((w) => w.code)).toContain('unreachable');
  });

  it('accepts a new game block identical to the seed', () => {
    const b: GameConfig = {
      game: 'pitcher',
      fallback_game: null,
      difficulty: { pitcher: D.difficulty.pitcher },
      step_rules: { pitcher: D.step_rules.pitcher },
    };
    const cfg: GameConfig = {
      game: 'pitcher',
      fallback_game: 'fb_quiz',
      difficulty: { pitcher: D.difficulty.pitcher, fb_quiz: D.difficulty.fb_quiz },
      step_rules: { pitcher: D.step_rules.pitcher, fb_quiz: D.step_rules.fb_quiz },
    };
    expect(validateGameConfig(cfg, b, OPTS).issues).toEqual([]);
  });

  it('compares locked params and step rules without regard to key order', () => {
    const reorder = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).reverse()) as T;
    const b: GameConfig = {
      game: 'pitcher',
      fallback_game: 'fb_quiz',
      difficulty: { pitcher: D.difficulty.pitcher, fb_quiz: D.difficulty.fb_quiz },
      step_rules: { pitcher: D.step_rules.pitcher, fb_quiz: D.step_rules.fb_quiz },
    };
    const cfg = clone(b);
    cfg.step_rules.fb_quiz = reorder(D.step_rules.fb_quiz);
    for (const m of MODES) cfg.difficulty.fb_quiz![m] = reorder(D.difficulty.fb_quiz[m]);
    expect(JSON.stringify(cfg.step_rules.fb_quiz)).not.toBe(JSON.stringify(D.step_rules.fb_quiz));
    const r = validateGameConfig(cfg, b, OPTS);
    expect(r.issues).toEqual([]);
    expect(r.warnings).toEqual([]);
    const fresh = clone(cfg);
    const noQuiz: GameConfig = {
      ...b,
      fallback_game: 'fb_spotdiff',
      difficulty: { pitcher: D.difficulty.pitcher },
      step_rules: { pitcher: D.step_rules.pitcher },
    };
    expect(validateGameConfig(fresh, noQuiz, OPTS).issues).toEqual([]);
  });

  it('sameJson ignores object key order but not array order', () => {
    expect(sameJson({ a: 1, b: { c: [1, 2], d: null } }, { b: { d: null, c: [1, 2] }, a: 1 })).toBe(true);
    expect(sameJson({ a: [1, 2] }, { a: [2, 1] })).toBe(false);
    expect(sameJson({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(sameJson(undefined, undefined)).toBe(true);
    expect(sameJson(1, '1')).toBe(false);
  });

  it('rejects a fallback outside the station options', () => {
    const cfg = edited((c) => {
      c.fallback_game = 'fb_frog';
      c.difficulty.fb_frog = clone(D.difficulty.fb_frog);
      c.step_rules.fb_frog = D.step_rules.fb_frog;
    });
    const r = validateGameConfig(cfg, base, ['fb_spotdiff']);
    expect(r.issues.some((i) => i.code === 'bad_fallback')).toBe(true);
  });

  it('requires blocks for the game and the fallback', () => {
    const cfg = edited((c) => {
      delete c.difficulty.fb_spotdiff;
    });
    expect(validateGameConfig(cfg, base, OPTS).issues.some((i) => i.code === 'missing')).toBe(true);
  });
});

describe('withGameConfig', () => {
  it('overrides only the config games', () => {
    const cfg = clone(base);
    cfg.difficulty.leafseeker!.easy.seconds = 100;
    const s = withGameConfig(D, cfg);
    expect(s.difficulty.leafseeker.easy.seconds).toBe(100);
    expect(s.difficulty.pitcher).toEqual(D.difficulty.pitcher);
    expect(D.difficulty.leafseeker.easy.seconds).toBe(120);
  });
});

describe('nextBangkokMidnight', () => {
  it('rolls at 17:00 UTC', () => {
    expect(nextBangkokMidnight(new Date('2026-12-17T16:59:59.000Z')).toISOString()).toBe('2026-12-17T17:00:00.000Z');
    expect(nextBangkokMidnight(new Date('2026-12-17T17:00:00.000Z')).toISOString()).toBe('2026-12-18T17:00:00.000Z');
  });
});
