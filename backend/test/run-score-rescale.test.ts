import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Mode, Settings } from '@bcq/shared';
import { runScoreCap } from '@bcq/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { closePool, exec, getPool, one } from '../src/db';
import { computeRunScore } from '../src/modules/cards/service';
import { settings } from '../src/settings';
import { TEST_DAY, paidSolo, resetClock, resetPlayerData, setBangkokTime } from './helpers';

const app = createApp();
const sql = readFileSync(resolve(__dirname, '../../database/migrations/020_run_score_scale.sql'), 'utf8');
const statements = sql
  .replace(/^--.*$/gm, '')
  .split(';')
  .map((x) => x.trim())
  .filter(Boolean);

let s: Settings;

async function migrate() {
  for (const statement of statements) await getPool().query(statement);
}

type Slot = { station?: number; spot?: number; atk: number | null; review?: string };

async function runWith(mode: Mode, oldScore: number, slots: Slot[]): Promise<number> {
  const { me, runId } = await paidSolo(app, { mode });
  for (const p of slots)
    await exec(
      getPool(),
      `INSERT INTO plays (user_id, run_id, station_id, spot_id, game_type, play_mode, play_date, attempt_no, raw_score, step, atk, tier, duration_ms, review_status)
       VALUES (?, ?, ?, ?, 'pitcher', ?, ?, 1, 0, 3, ?, 'seedling', 60000, ?)`,
      [me.id, runId, p.station ?? null, p.spot ?? null, mode, TEST_DAY, p.atk, p.review ?? 'none'],
    );
  await exec(getPool(), 'UPDATE runs SET run_score = ? WHERE id = ?', [oldScore, runId]);
  return runId;
}

const stored = async (runId: number) =>
  Number((await one<{ n: number }>(getPool(), 'SELECT run_score AS n FROM runs WHERE id = ?', [runId]))?.n);

const HERO = [1, 2, 3, 4, 5, 7, 8, 9, 10];
const full = (atk: number): Slot[] => [
  ...HERO.map((station) => ({ station, atk })),
  { station: 6, atk: null },
  ...[1, 2, 3].map((spot) => ({ spot, atk })),
];

describe('migration 020: run scores already stored move to the 8,000 / 9,000 / 10,000 scale', () => {
  beforeAll(async () => {
    s = await settings();
  });
  beforeEach(async () => {
    setBangkokTime('10:00');
    await resetPlayerData();
  });
  afterAll(async () => {
    resetClock();
    await closePool();
  });

  it('a full run of each mode gets exactly the new full score', async () => {
    for (const mode of ['easy', 'medium', 'hard'] as const) {
      const top = s.atk_table[mode].at(-1)!;
      const id = await runWith(mode, top * 12, full(top));
      await migrate();
      expect(await stored(id)).toBe(runScoreCap(mode));
    }
  });

  it('stored scores equal what the API computes: best play per station, voided and heritage plays left out', async () => {
    const ids: [number, Mode][] = [
      [
        await runWith('easy', 4100, [
          { station: 1, atk: 1500 },
          { station: 2, atk: 1300 },
          { station: 3, atk: 1300 },
        ]),
        'easy',
      ],
      [
        await runWith('medium', 3000, [
          { station: 1, atk: 400 },
          { station: 1, atk: 2000 },
          { station: 2, atk: 2000, review: 'voided' },
          { station: 3, atk: 1000, review: 'pending' },
          { station: 6, atk: null },
        ]),
        'medium',
      ],
      [
        await runWith('hard', 20700, [
          ...HERO.slice(1).map((station) => ({ station, atk: 2500 })),
          { spot: 1, atk: 700 },
        ]),
        'hard',
      ],
    ];
    await migrate();
    expect(await Promise.all(ids.map(([id]) => stored(id)))).toEqual([1820, 1130, 6900]);
    for (const [id, mode] of ids) expect(await stored(id)).toBe(await computeRunScore(getPool(), id, mode, s));
  });

  it('running it again changes nothing, so it is never scaled twice', async () => {
    const id = await runWith('medium', 16750, [
      ...HERO.slice(1).map((station) => ({ station, atk: 2000 })),
      { station: 1, atk: 750 },
    ]);
    await migrate();
    await migrate();
    expect(await stored(id)).toBe(6280);
  });

  it('a run without a scoring play is left as it is', async () => {
    const id = await runWith('easy', 0, [{ station: 6, atk: null }]);
    await migrate();
    expect(await stored(id)).toBe(0);
  });
});
