import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closePool, exec, getPool, one, q } from '../src/db';

afterAll(() => closePool());

const FILE = resolve(__dirname, '../../database/migrations/026_gp_boost.sql');

function statements(sql: string): string[] {
  const out: string[] = [];
  let delimiter = ';';
  let buffer = '';
  for (const line of sql.split(/\r?\n/)) {
    const change = /^DELIMITER\s+(\S+)\s*$/.exec(line);
    if (change) {
      delimiter = change[1]!;
      continue;
    }
    if (!buffer && (line.startsWith('--') || !line.trim())) continue;
    buffer += `${line}\n`;
    const text = buffer.trimEnd();
    if (text.endsWith(delimiter)) {
      out.push(text.slice(0, -delimiter.length));
      buffer = '';
    }
  }
  return out;
}

async function migrate() {
  const conn = await getPool().getConnection();
  try {
    for (const s of statements(readFileSync(FILE, 'utf8'))) await conn.query(s);
  } finally {
    conn.release();
  }
}

async function setting<T>(key: string): Promise<T | undefined> {
  const row = await one<{ v: string | T }>(getPool(), 'SELECT setting_value AS v FROM settings WHERE setting_key = ?', [
    key,
  ]);
  if (!row) return undefined;
  return (typeof row.v === 'string' ? JSON.parse(row.v) : row.v) as T;
}

type Gp = Record<string, number>;

async function setGp(g: Gp) {
  await exec(getPool(), "UPDATE settings SET setting_value = ? WHERE setting_key = 'gp_sources'", [JSON.stringify(g)]);
}

async function history(since: number) {
  return q<{ o: string | Gp; n: string | Gp; who: number | null }>(
    getPool(),
    "SELECT old_value AS o, new_value AS n, updated_by AS who FROM settings_history WHERE setting_key = 'gp_sources' AND id > ? ORDER BY id",
    [since],
  );
}

const json = (v: string | Gp): Gp => (typeof v === 'string' ? (JSON.parse(v) as Gp) : v);

describe('migration 026 (temporary GP boost)', () => {
  let before: Gp;
  let last: number;
  beforeEach(async () => {
    before = (await setting<Gp>('gp_sources'))!;
    last = Number((await one<{ n: number }>(getPool(), 'SELECT COALESCE(MAX(id), 0) AS n FROM settings_history'))?.n);
    await exec(getPool(), "DELETE FROM schema_version WHERE version = '1.0.25'");
  });
  afterEach(async () => {
    await setGp(before);
    await exec(getPool(), 'DELETE FROM settings_history WHERE id > ?', [last]);
  });

  it('sets hard 1.7, medium 1.7, easy 1.9 from 3/8/8 once, with one history row', async () => {
    await setGp({ ...before, play_divisor_hard: 3, play_divisor_medium: 8, play_divisor_easy: 8 });
    await migrate();
    await migrate();

    expect(await setting<Gp>('gp_sources')).toMatchObject({
      ...before,
      play_divisor_hard: 1.7,
      play_divisor_medium: 1.7,
      play_divisor_easy: 1.9,
    });
    const rows = await history(last);
    expect(rows).toHaveLength(1);
    expect(json(rows[0]!.o)).toMatchObject({ play_divisor_hard: 3, play_divisor_medium: 8, play_divisor_easy: 8 });
    expect(json(rows[0]!.n)).toMatchObject({
      play_divisor_hard: 1.7,
      play_divisor_medium: 1.7,
      play_divisor_easy: 1.9,
    });
    expect(rows[0]!.who).toBeNull();

    const v = await one<{ n: number }>(getPool(), "SELECT COUNT(*) AS n FROM schema_version WHERE version = '1.0.25'");
    expect(Number(v?.n)).toBe(1);
  });

  it('keeps a divisor staff already changed', async () => {
    await setGp({ ...before, play_divisor_hard: 4, play_divisor_medium: 8, play_divisor_easy: 8 });
    await migrate();
    expect(await setting<Gp>('gp_sources')).toMatchObject({
      play_divisor_hard: 4,
      play_divisor_medium: 1.7,
      play_divisor_easy: 1.9,
    });
  });

  it('writes nothing when no divisor is at its old default', async () => {
    await setGp({ ...before, play_divisor_hard: 4, play_divisor_medium: 6, play_divisor_easy: 5 });
    await migrate();
    expect(await setting<Gp>('gp_sources')).toMatchObject({
      play_divisor_hard: 4,
      play_divisor_medium: 6,
      play_divisor_easy: 5,
    });
    expect(await history(last)).toHaveLength(0);
  });
});
