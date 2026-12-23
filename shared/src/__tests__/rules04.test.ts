// One test (or group) per rule in docs/04-rules.md. Values come from the seed settings, never from literals in src.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS as S,
  atkFor,
  tierForStep,
  TIER_SYMBOLS,
  scorePlay,
  shouldUpgrade,
  playGp,
  exploreGp,
  replayDelta,
  heritageStationGp,
  expectedRunGp,
  duelWinGp,
  runBonuses,
  runScore,
  runScoreCap,
  groupAverage,
  rankBoard,
  MODES,
  gpToBaht,
  bahtToGp,
  discountFor,
  checkDiscountRequest,
  discountOn,
  discountAllowedForBill,
  maxRedeemableGp,
  resolveTurn,
  matchStatus,
  fillDeck,
  withinBand,
  hasHabitatAdvantage,
  botPick,
  randomUnusedIndex,
  checkSeats,
  orderTotal,
  playsLeft,
  parseQr,
  formatStationQr,
  cardSerial,
  serialSlot,
  plausibilityFlags,
  checkNickname,
  isRandomNickname,
  randomNickname,
  maxAtkByMode,
  computeStep,
} from '../index';
import type { BoardRow, DuelCard } from '../index';

describe('04 §1 mode', () => {
  it('every game has difficulty values for all 3 modes', () => {
    for (const [game, byMode] of Object.entries(S.difficulty)) {
      expect(Object.keys(byMode).sort(), game).toEqual(['easy', 'hard', 'medium']);
    }
    expect(Object.keys(S.difficulty)).toHaveLength(19);
  });
});

describe('04 §2 step → ATK → rarity', () => {
  it('ATK table rows per mode', () => {
    expect([0, 4, 5, 6, 7, 8, 9, 10].map((s) => atkFor(s, 'easy', S.atk_table))).toEqual([
      300, 300, 500, 700, 900, 1100, 1300, 1500,
    ]);
    expect([0, 5, 10].map((s) => atkFor(s, 'medium', S.atk_table))).toEqual([400, 750, 2000]);
    expect([0, 5, 10].map((s) => atkFor(s, 'hard', S.atk_table))).toEqual([500, 1000, 2500]);
    expect(maxAtkByMode(S.atk_table)).toEqual({ easy: 1500, medium: 2000, hard: 2500 });
  });
  it('step → tier', () => {
    const t = (s: number) => tierForStep(s, S.step_to_tier);
    expect([0, 4, 5, 6, 7, 8, 9, 10].map(t)).toEqual([
      'seedling',
      'seedling',
      'common',
      'common',
      'rare',
      'rare',
      'epic',
      'legend',
    ]);
  });
  it('rarity uses shapes and counts, not colour alone', () => {
    expect(TIER_SYMBOLS).toMatchObject({ seedling: '●', common: '●●', rare: '◆◆◆', epic: '★★★★', legend: '✦✦✦✦✦' });
  });
  it('step 0–4 still gives a card', () => {
    const r = scorePlay('pipes', { rawScore: 0, durationMs: 60000, finishedLevels: 0 }, 'easy', 'hero', S);
    expect(r).toMatchObject({ step: 0, atk: 300, tier: 'seedling' });
  });
});

describe('04 §3 card kinds', () => {
  it('station 6 gives a heritage card with no ATK but GP = row ATK ÷ 10', () => {
    const raw = { rawScore: 1, durationMs: 60000, extra: { solved: 1, moves: 30, seconds: 60, correct: 1 } };
    const r = scorePlay('lotuspuzzle', raw, 'medium', 'heritage', S);
    expect(r.atk).toBeNull();
    expect(r.tier).toBe('heritage');
    expect(r.gpValue).toBe(heritageStationGp(r.step, 'medium', S));
    expect(r.gpValue).toBe(250);
  });
  it('explorer card uses the same mode row, GP = ATK ÷ 20 capped at 100', () => {
    const r = scorePlay(
      'explorer_lens',
      { rawScore: 0, durationMs: 9000, extra: { shots: [1, 1, 1] } },
      'hard',
      'explorer',
      S,
    );
    expect(r.atk).toBe(2500);
    expect(r.gpValue).toBe(100);
    expect(exploreGp(750, S.gp_sources)).toBe(37);
  });
  it('same species again keeps the higher ATK (upgrade, never downgrade)', () => {
    expect(shouldUpgrade({ atk: 1000, step: 6 }, { atk: 750, step: 5 })).toBe(false);
    expect(shouldUpgrade({ atk: 1000, step: 6 }, { atk: 1250, step: 7 })).toBe(true);
    expect(shouldUpgrade(null, { atk: 400, step: 0 })).toBe(true);
    expect(shouldUpgrade({ atk: null, step: 8 }, { atk: null, step: 9 })).toBe(true);
  });
  it('serial number BCQ27-07-000123', () => {
    expect(cardSerial(2027, serialSlot('No.07/10'), 123)).toBe('BCQ27-07-000123');
    expect(serialSlot('E1/03')).toBe('E1');
  });
});

describe('04 §4 replays', () => {
  it('3 plays per station per day', () => {
    expect(S.replays_per_day).toBe(3);
    expect(playsLeft(2, S.replays_per_day)).toBe(1);
    expect(playsLeft(3, S.replays_per_day)).toBe(0);
  });
  it('an explorer card replay pays only the difference over the best result', () => {
    expect(replayDelta(125, 75)).toBe(50);
    expect(replayDelta(50, 75)).toBe(0);
    expect(replayDelta(75, 0)).toBe(75);
  });
});

describe('04 §5 GP sources', () => {
  it('without a mode divisor game GP = ATK ÷ play_divisor, explorer ÷ 20, always rounded down', () => {
    expect(playGp(750, S.gp_sources)).toBe(75);
    expect(playGp(1250, S.gp_sources)).toBe(125);
    expect(exploreGp(1250, S.gp_sources)).toBe(62);
  });
  it('GP per mode is ATK ÷ the mode divisor rounded to the nearest ten', () => {
    const g = { ...S.gp_sources, play_divisor_hard: 3, play_divisor_medium: 8, play_divisor_easy: 8 };
    expect(playGp(2500, g, 'hard')).toBe(830);
    expect(playGp(500, g, 'hard')).toBe(170);
    expect(playGp(1250, g, 'medium')).toBe(160);
    expect(playGp(1000, g, 'medium')).toBe(130);
    expect(playGp(500, g, 'easy')).toBe(60);
    expect(playGp(1500, g, 'easy')).toBe(190);
    const { play_divisor_medium: _m, ...legacy } = S.gp_sources;
    expect(playGp(1250, legacy, 'medium')).toBe(125);
  });
  it('decimal divisors pay the boosted GP', () => {
    const g = { ...S.gp_sources, play_divisor_hard: 1.7, play_divisor_medium: 1.7, play_divisor_easy: 1.9 };
    expect(playGp(1900, g, 'hard')).toBe(1120);
    expect(playGp(1500, g, 'medium')).toBe(880);
    expect(playGp(1100, g, 'easy')).toBe(580);
  });
  it('duel win +10 up to 30 a day, bots give nothing', () => {
    expect(duelWinGp(0, false, S.gp_sources)).toBe(10);
    expect(duelWinGp(25, false, S.gp_sources)).toBe(5);
    expect(duelWinGp(30, false, S.gp_sources)).toBe(0);
    expect(duelWinGp(0, true, S.gp_sources)).toBe(0);
  });
  it('end of run bonuses: all 10 +200, step 10 everywhere +300, 25 species +100', () => {
    const b = runBonuses(
      {
        stationsPassed: 10,
        totalStations: 10,
        stationSteps: Array(10).fill(10),
        speciesCollected: 25,
        speciesInSeason: 25,
        alreadyAwarded: { complete: false, perfect: false, set: false },
      },
      S.gp_sources,
    );
    expect(b).toEqual([
      { reason: 'complete_bonus', delta: 200 },
      { reason: 'perfect_bonus', delta: 300 },
      { reason: 'set_bonus', delta: 100 },
    ]);
    const none = runBonuses(
      {
        stationsPassed: 9,
        totalStations: 10,
        stationSteps: Array(9).fill(10),
        speciesCollected: 3,
        speciesInSeason: 25,
        alreadyAwarded: { complete: false, perfect: false, set: false },
      },
      S.gp_sources,
    );
    expect(none).toEqual([]);
  });
  // the GDD v0.3 §6 runs, with station games priced by the divisor of the mode (2026-12-23)
  const cols = [
    { step: 5, explorer: 1, quiz: 4, signs: 0, set: false },
    { step: 7, explorer: 2, quiz: 7, signs: 5, set: false },
    { step: 10, explorer: 3, quiz: 10, signs: 25, set: true },
  ];
  const expected = { easy: [1105, 1755, 3250], medium: [1417, 2289, 3925], hard: [3830, 6025, 9725] } as const;
  for (const mode of ['easy', 'medium', 'hard'] as const) {
    it(`GDD table row ${mode}`, () => {
      const got = cols.map((c) =>
        expectedRunGp(
          {
            mode,
            step: c.step,
            stations: 10,
            explorerCards: c.explorer,
            explorerStep: c.step,
            quizCorrect: c.quiz,
            signsScanned: c.signs,
            allTen: true,
            setBonus: c.set,
          },
          S,
        ),
      );
      expect(got).toEqual(expected[mode]);
    });
  }
});

describe('04 §6 run score and leaderboard', () => {
  const hero = (atk: number) => ({ kind: 'hero' as const, atk });
  const explorer = (atk: number) => ({ kind: 'explorer' as const, atk });

  it('full run score is 8,000 easy, 9,000 medium, 10,000 hard (owner 2026-12-21)', () => {
    expect(MODES.map((m) => [m, runScoreCap(m)])).toEqual([
      ['easy', 8000],
      ['medium', 9000],
      ['hard', 10000],
    ]);
  });
  it('9 hero + 3 explorer cards at top ATK give the full score; station 6 and a 4th explorer card never count', () => {
    for (const mode of MODES) {
      const top = S.atk_table[mode].at(-1)!;
      const cards = [
        ...Array(9).fill(hero(top)),
        { kind: 'heritage' as const, atk: null, stationId: 6 },
        ...Array(4).fill(explorer(top)),
      ];
      expect(runScore(cards, mode, S.atk_table)).toBe(runScoreCap(mode));
    }
  });
  it('run score = the ATK sum on the scale of the mode, rounded to the nearest 10', () => {
    expect(runScore([hero(2000)], 'medium', S.atk_table)).toBe(750);
    expect(runScore([hero(1000)], 'medium', S.atk_table)).toBe(380);
    expect(runScore([hero(1500), hero(1300), hero(1300)], 'easy', S.atk_table)).toBe(1820);
    expect(runScore([...Array(8).fill(hero(2500)), hero(700)], 'hard', S.atk_table)).toBe(6900);
    expect(runScore([], 'hard', S.atk_table)).toBe(0);
  });
  it('the new scale keeps the order of the ATK sums: no player overtakes or ties another', () => {
    for (const mode of MODES) {
      const steps = S.atk_table[mode];
      let sums = new Map<number, number[]>([[0, []]]);
      for (let i = 0; i < 12; i++) {
        const next = new Map(sums);
        for (const [sum, cards] of sums) for (const atk of steps) next.set(sum + atk, [...cards, atk]);
        sums = next;
      }
      const scores = [...sums.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([, atks]) => atks.map((atk, i) => (i < 9 ? hero(atk) : explorer(atk))))
        .map((cards) => runScore(cards, mode, S.atk_table));
      for (let i = 1; i < scores.length; i++) expect(scores[i]).toBeGreaterThan(scores[i - 1]);
      expect(scores.every((n) => n % 10 === 0)).toBe(true);
    }
  });
  it('group = mean of registered playing members (non-playing host left out)', () => {
    expect(
      groupAverage([
        { score: 10000, plays: true },
        { score: 0, plays: true },
        { score: 99999, plays: false },
      ]),
    ).toBe(5000);
  });
  it('group score ends in 0 like every other score', () => {
    expect(groupAverage([750, 380, 380].map((score) => ({ score, plays: true })))).toBe(500);
    expect(groupAverage([6900, 5770].map((score) => ({ score, plays: true })))).toBe(6340);
  });
  it('solo board keeps one best run per player; ties go to whoever finished first', () => {
    const rows = [
      { entityId: 1, userId: 7, displayName: 'A', score: 9000, mode: 'hard', completedAt: '2027-01-01T05:00:00Z' },
      { entityId: 2, userId: 7, displayName: 'A', score: 12000, mode: 'hard', completedAt: '2027-01-01T06:00:00Z' },
      { entityId: 3, userId: 8, displayName: 'B', score: 12000, mode: 'hard', completedAt: '2027-01-01T04:00:00Z' },
      { entityId: 4, userId: 9, displayName: 'C', score: 20000, mode: 'hard', completedAt: null, flagged: true },
      { entityId: 5, userId: 10, displayName: 'D', score: 15000, mode: 'hard', completedAt: null, hidden: true },
    ] as const;
    const b = rankBoard(
      rows.map((r) => ({ ...r })),
      { solo: true, mode: 'hard' },
    );
    expect(b.map((r) => [r.rank, r.entityId])).toEqual([
      [1, 3],
      [2, 2],
    ]);
  });

  describe('boards are split by mode (owner 2026-12-15)', () => {
    const rows: BoardRow[] = [
      {
        entityId: 1,
        userId: 1,
        displayName: 'hard-top',
        score: 29000,
        mode: 'hard',
        completedAt: '2027-01-01T05:00:00Z',
      },
      {
        entityId: 2,
        userId: 2,
        displayName: 'easy-top',
        score: 18000,
        mode: 'easy',
        completedAt: '2027-01-01T05:00:00Z',
      },
      {
        entityId: 3,
        userId: 3,
        displayName: 'medium-a',
        score: 20000,
        mode: 'medium',
        completedAt: '2027-01-01T06:00:00Z',
      },
      {
        entityId: 4,
        userId: 4,
        displayName: 'medium-b',
        score: 20000,
        mode: 'medium',
        completedAt: '2027-01-01T04:00:00Z',
      },
      {
        entityId: 5,
        userId: 5,
        displayName: 'two-modes',
        score: 30000,
        mode: 'hard',
        completedAt: '2027-01-01T03:00:00Z',
      },
      {
        entityId: 6,
        userId: 5,
        displayName: 'two-modes',
        score: 9000,
        mode: 'easy',
        completedAt: '2027-01-01T07:00:00Z',
      },
    ];

    it('a board never holds a row of another mode', () => {
      for (const mode of MODES) {
        for (const solo of [true, false]) {
          const b = rankBoard(rows, { solo, mode });
          expect(b.length).toBeGreaterThan(0);
          expect(b.every((r) => r.mode === mode)).toBe(true);
        }
      }
    });

    it('a capped hard score does not push easy players down: each mode has its own rank 1', () => {
      expect(rankBoard(rows, { solo: true, mode: 'easy' }).map((r) => [r.rank, r.displayName, r.score])).toEqual([
        [1, 'easy-top', 18000],
        [2, 'two-modes', 9000],
      ]);
      expect(rankBoard(rows, { solo: true, mode: 'hard' }).map((r) => [r.rank, r.displayName])).toEqual([
        [1, 'two-modes'],
        [2, 'hard-top'],
      ]);
    });

    it('a player who played two modes keeps the best run of each mode on that mode board', () => {
      const easy = rankBoard(rows, { solo: true, mode: 'easy' }).find((r) => r.userId === 5);
      const hard = rankBoard(rows, { solo: true, mode: 'hard' }).find((r) => r.userId === 5);
      expect(easy?.score).toBe(9000);
      expect(hard?.score).toBe(30000);
    });

    it('ranking inside one mode is unchanged: score first, then whoever finished first', () => {
      expect(rankBoard(rows, { solo: true, mode: 'medium' }).map((r) => [r.rank, r.displayName])).toEqual([
        [1, 'medium-b'],
        [2, 'medium-a'],
      ]);
      const mixed = rankBoard(rows, { solo: true, mode: 'medium' });
      const alone = rankBoard(
        rows.filter((r) => r.mode === 'medium'),
        { solo: true, mode: 'medium' },
      );
      expect(mixed).toEqual(alone);
    });

    it('limit applies after the mode filter', () => {
      expect(rankBoard(rows, { solo: true, mode: 'hard', limit: 1 }).map((r) => r.displayName)).toEqual(['two-modes']);
    });
  });
});

describe('04 §7 prices and seats', () => {
  it('prices from settings', () => {
    expect(orderTotal('solo', 'adult', 1, S.prices).amount).toBe(120);
    expect(orderTotal('solo', 'under15', 1, S.prices).amount).toBe(80);
    expect(orderTotal('team', 'adult', 4, S.prices).amount).toBe(400);
    expect(orderTotal('school', 'adult', 30, S.prices).amount).toBe(1800);
  });
  it('team 2–6, school ≥ 10', () => {
    expect(checkSeats('team', 1, S.group_sizes).ok).toBe(false);
    expect(checkSeats('team', 6, S.group_sizes).ok).toBe(true);
    expect(checkSeats('team', 7, S.group_sizes).ok).toBe(false);
    expect(checkSeats('school', 9, S.group_sizes).ok).toBe(false);
    expect(checkSeats('school', 120, S.group_sizes).ok).toBe(true);
    expect(checkSeats('solo', 2, S.group_sizes).ok).toBe(false);
  });
  it('max players per phone', () => {
    expect(S.max_players_per_phone).toBe(5);
  });
});

describe('04 §8 redeem', () => {
  it('1,939 GP = 38 ฿ and uses 1,900 GP', () => {
    expect(gpToBaht(1939, S.gp_rate)).toBe(38);
    expect(bahtToGp(38, S.gp_rate)).toBe(1900);
    expect(discountFor(1939, S.gp_rate)).toEqual({ baht: 38, gpUsed: 1900 });
  });
  it('minimum 500, steps of 100, within balance', () => {
    expect(checkDiscountRequest(400, 1000, S.redeem)).toEqual({ ok: false, code: 'REDEEM_MIN' });
    expect(checkDiscountRequest(550, 1000, S.redeem)).toEqual({ ok: false, code: 'REDEEM_STEP' });
    expect(checkDiscountRequest(1100, 1000, S.redeem)).toEqual({ ok: false, code: 'GP_NOT_ENOUGH' });
    expect(checkDiscountRequest(500, 1000, S.redeem)).toEqual({ ok: true });
    expect(maxRedeemableGp(1939, S.redeem)).toBe(1900);
    expect(maxRedeemableGp(499, S.redeem)).toBe(0);
  });
  it('the bill discount is on unless staff switched it off', () => {
    expect(discountOn(S)).toBe(true);
    expect(discountOn({ discount: { enabled: false } })).toBe(false);
    expect(discountOn({ discount: { enabled: true } })).toBe(true);
    expect(discountOn({})).toBe(true);
  });
  it('discount at most 50 % of the bill', () => {
    expect(discountAllowedForBill(38, 76, S.redeem.max_bill_pct)).toBe(true);
    expect(discountAllowedForBill(38, 75, S.redeem.max_bill_pct)).toBe(false);
    expect(discountAllowedForBill(10, 0, S.redeem.max_bill_pct)).toBe(false);
  });
});

describe('04 §9 duel', () => {
  const card = (atk: number, element: DuelCard['element'] = null, id = 1): DuelCard => ({ id, atk, element });
  it('habitat bonus: forest > water > dry > forest, +20 %', () => {
    expect(hasHabitatAdvantage('forest', 'water')).toBe(true);
    expect(hasHabitatAdvantage('water', 'dry')).toBe(true);
    expect(hasHabitatAdvantage('dry', 'forest')).toBe(true);
    expect(hasHabitatAdvantage('water', 'forest')).toBe(false);
    const r = resolveTurn(card(1000, 'forest'), card(1150, 'water'), S.duel);
    expect(r).toMatchObject({ p1Atk: 1200, p2Atk: 1150, result: 'p1' });
  });
  it('bonus can be switched off', () => {
    const r = resolveTurn(card(1000, 'forest'), card(1150, 'water'), { ...S.duel, habitat_bonus: false });
    expect(r.result).toBe('p2');
  });
  it('equal ATK = draw, nobody scores', () => {
    expect(resolveTurn(card(750), card(750), S.duel).result).toBe('draw');
  });
  it('first to 3 wins; 5 turns level → sudden death', () => {
    expect(matchStatus({ p1: 3, p2: 1, turnsPlayed: 4 }, S.duel)).toEqual({ state: 'finished', winner: 'p1' });
    expect(matchStatus({ p1: 2, p2: 2, turnsPlayed: 4 }, S.duel)).toEqual({ state: 'playing' });
    expect(matchStatus({ p1: 2, p2: 2, turnsPlayed: 5 }, S.duel)).toEqual({ state: 'sudden_death' });
    expect(matchStatus({ p1: 2, p2: 1, turnsPlayed: 5 }, S.duel)).toEqual({ state: 'finished', winner: 'p1' });
  });
  it('deck of 5 filled with borrowed seedlings ATK 300', () => {
    const d = fillDeck([card(1000)], S.duel);
    expect(d).toHaveLength(5);
    expect(d.slice(1).every((c) => c.id === null && c.atk === 300 && c.element === null)).toBe(true);
  });
  it('random matching within ±band % (GDD 15 %; the seed pairs any decks: 100, migration 012)', () => {
    expect(withinBand(5000, 5700, 15)).toBe(true);
    expect(withinBand(5000, 6000, 15)).toBe(false);
    expect(S.duel.match_atk_band_pct).toBe(100);
    expect(withinBand(1500, 10300, S.duel.match_atk_band_pct)).toBe(true);
  });
  it('timeout picks an unused card; bots always pick unused cards', () => {
    const deck = [card(300), card(500), card(900)];
    expect(randomUnusedIndex(deck, [true, false, true], () => 0.99)).toBe(1);
    for (const lvl of ['easy', 'medium', 'hard'] as const) {
      expect(botPick(lvl, deck, [true, true, false], [card(400)], S.duel)).toBe(2);
    }
    expect(botPick('hard', deck, [false, false, false], [card(400)], S.duel)).toBe(1);
  });
  it('pick time 10 s, 5 turns, 3 wins', () => {
    expect(S.duel).toMatchObject({ pick_seconds: 10, turns: 5, wins_needed: 3, borrowed_atk: 300 });
  });
});

describe('04 §10 anti-cheat', () => {
  it('QR payload format round-trips and rejects junk', () => {
    const txt = formatStationQr(9, 'abcDEF123_-xyz00');
    expect(txt).toBe('BCQ:S:9:abcDEF123_-xyz00');
    expect(parseQr(txt)).toEqual({ kind: 'station', stationId: 9, sig: 'abcDEF123_-xyz00' });
    // the old daily codes (with a date) no longer count
    expect(parseQr('BCQ:S:9:20270115:abcDEF123_-xyz00')).toEqual({ kind: 'invalid' });
    expect(parseQr('https://game.example.org/q/' + encodeURIComponent(txt))).toMatchObject({ kind: 'station' });
    expect(parseQr('BCQ:P:13')).toEqual({ kind: 'sign', plantId: 13 });
    expect(parseQr('hello')).toEqual({ kind: 'invalid' });
  });
  it('check-in token lives 30 minutes', () => {
    expect(S.checkin_token_minutes).toBe(30);
  });
  it('suspicious results are flagged', () => {
    expect(
      plausibilityFlags({ gameId: 'pitcher', step: 10, durationMs: 2000, limitSeconds: 60, rawScore: 2000 }),
    ).toContain('too_fast');
    expect(
      plausibilityFlags({
        gameId: 'pitcher',
        step: 6,
        durationMs: 60000,
        limitSeconds: 60,
        rawScore: 1200,
        maxTapsPerSecond: 30,
      }),
    ).toContain('tap_rate');
    expect(plausibilityFlags({ gameId: 'pipes', step: 6, durationMs: 50000, limitSeconds: 60, rawScore: 3 })).toEqual(
      [],
    );
  });
  it('nickname filter', () => {
    expect(checkNickname('นักสำรวจใบไม้')).toEqual({ ok: true, value: 'นักสำรวจใบไม้' });
    expect(checkNickname('f u c k')).toMatchObject({ ok: false, code: 'NICKNAME_BAD' });
    expect(checkNickname('   ')).toMatchObject({ ok: false });
  });
  it('only a name the random word list can make counts as a random name', () => {
    for (const r of [0, 0.31, 0.62, 0.999]) expect(isRandomNickname(randomNickname(() => r))).toBe(true);
    for (const name of ['นักสำรวจใบไม้9', 'นักสำรวจใบไม้142', 'นักสำรวจ42', 'ใบไม้42', 'นักสำรวจใบไม้42 ', 'มะลิ42', ''])
      expect(isRandomNickname(name)).toBe(false);
    const words = { adj: ['นักเดิน'], noun: ['ป่า'] };
    expect(isRandomNickname('นักเดินป่า10', words)).toBe(true);
    expect(isRandomNickname('นักเดินป่า10')).toBe(false);
  });
});

describe('05 step formulas (all 19 games)', () => {
  const st = (g: Parameters<typeof computeStep>[0], raw: object, mode: 'easy' | 'medium' | 'hard' = 'medium') =>
    computeStep(g, { rawScore: 0, durationMs: 60000, ...raw }, mode, S);
  it('pitcher thresholds', () => {
    expect(st('pitcher', { rawScore: 199 })).toBe(0);
    expect(st('pitcher', { rawScore: 1000 })).toBe(5);
    expect(st('pitcher', { rawScore: 5000 })).toBe(10);
  });
  it('counts', () => {
    for (const g of [
      'leafseeker',
      'rainforest_ar',
      'pollinator',
      'butterfly_ar',
      'fb_quiz',
      'fb_rainforest',
    ] as const) {
      expect(st(g, { rawScore: 7 })).toBe(7);
      expect(st(g, { rawScore: 12 })).toBe(10);
    }
  });
  it('folkswipe round(correct ÷ 15 × 10)', () => {
    expect(st('folkswipe', { rawScore: 15 })).toBe(10);
    expect(st('folkswipe', { rawScore: 8 })).toBe(5);
  });
  it('pipes 2 steps per level', () => {
    expect(st('pipes', { finishedLevels: 3 })).toBe(6);
    expect(st('pipes', { finishedLevels: 5 })).toBe(10);
  });
  it('cottoncatch points against the thresholds', () => {
    expect(st('cottoncatch', { rawScore: 0 })).toBe(0);
    expect(st('cottoncatch', { rawScore: 550 })).toBe(5);
    expect(st('cottoncatch', { rawScore: 1400 })).toBe(10);
  });
  it('lotus puzzle solved at par = 10, slow = lower, unsolved ≤ 4', () => {
    expect(st('lotuspuzzle', { extra: { solved: 1, moves: 40, seconds: 100, correct: 1 } })).toBe(10);
    expect(st('lotuspuzzle', { extra: { solved: 1, moves: 60, seconds: 150, correct: 1 } })).toBe(6);
    expect(st('lotuspuzzle', { extra: { solved: 0, moves: 60, seconds: 180, correct: 0.6 } })).toBe(2);
  });
  it('root maze levels + hearts + time', () => {
    expect(st('rootmaze', { finishedLevels: 3, livesLeft: 3, extra: { timeLeft: 60 } })).toBe(10);
    expect(st('rootmaze', { finishedLevels: 3, livesLeft: 3, extra: { timeLeft: 30 } })).toBe(9);
    expect(st('rootmaze', { finishedLevels: 0, livesLeft: 3, extra: { timeLeft: 60 } })).toBe(0);
  });
  it('explorer lens mean of 3 shots', () => {
    expect(st('explorer_lens', { extra: { shots: [1, 0.5, 0.6] } })).toBe(7);
  });
  it('ratio of difficulty param', () => {
    expect(st('fb_spotdiff', { rawScore: 4 })).toBe(5); // 8 differences in medium
    expect(st('fb_frog', { rawScore: 15 })).toBe(10);
    expect(st('fb_lotusload', { rawScore: 5 })).toBe(5);
    expect(st('fb_planthome', { rawScore: 7 })).toBe(7);
  });
  it('orchid match and CAM water', () => {
    expect(st('fb_orchidmatch', { extra: { pairsFound: 8, flips: 24, seconds: 40 } })).toBe(10);
    expect(st('fb_orchidmatch', { extra: { pairsFound: 4, flips: 30, seconds: 75 } })).toBe(2);
    expect(st('fb_camwater', { rawScore: 74 })).toBe(7);
  });
});
