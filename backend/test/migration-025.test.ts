import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { closePool, exec, getPool, one, q } from '../src/db';

afterAll(() => closePool());

const FILE = resolve(__dirname, '../../database/migrations/025_tree_exchange.sql');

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

describe('migration 025 (trees for GP)', () => {
  it('adds the tree tables, column, reward and settings, also when it runs twice', async () => {
    await migrate();
    await migrate();

    const table = await one<{ n: number }>(
      getPool(),
      "SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'tree_days'",
    );
    expect(Number(table?.n)).toBe(1);

    const column = await one<{ t: string; n: string }>(
      getPool(),
      "SELECT COLUMN_TYPE AS t, IS_NULLABLE AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'redemptions' AND COLUMN_NAME = 'tree_day'",
    );
    expect(column).toEqual({ t: 'date', n: 'YES' });

    const index = await q<{ c: string }>(
      getPool(),
      "SELECT COLUMN_NAME AS c FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'redemptions' AND INDEX_NAME = 'ix_redeem_tree_day' ORDER BY SEQ_IN_INDEX",
    );
    expect(index.map((r) => r.c)).toEqual(['tree_day', 'status']);

    const rewards = await q<{
      name_th: string;
      name_en: string;
      name_zh: string;
      cost_gp: number;
      stock: number | null;
      active: number;
    }>(getPool(), "SELECT name_th, name_en, name_zh, cost_gp, stock, active FROM rewards WHERE kind = 'tree'");
    expect(rewards).toHaveLength(1);
    expect(rewards[0]).toMatchObject({ name_th: 'ต้นไม้', name_en: 'A tree', name_zh: '一棵树苗', stock: null });
    expect(Number(rewards[0]?.cost_gp)).toBe(9000);
    expect(Number(rewards[0]?.active)).toBe(1);

    const tree = await setting<{ enabled: boolean; total: number; pickup: { th: string } }>('tree_exchange');
    expect(tree?.enabled).toBe(false);
    expect(tree?.total).toBe(100);
    expect(tree?.pickup.th).toBe('');

    const gp = await setting<Record<string, number>>('gp_sources');
    expect(gp).toMatchObject({ play_divisor_hard: 3, play_divisor_medium: 8, play_divisor_easy: 8 });

    const v = await one<{ n: number }>(getPool(), "SELECT COUNT(*) AS n FROM schema_version WHERE version = '1.0.24'");
    expect(Number(v?.n)).toBe(1);
  });

  it('keeps a play divisor staff already changed', async () => {
    const before = await setting<Record<string, number>>('gp_sources');
    await exec(
      getPool(),
      "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.play_divisor_hard', 4) WHERE setting_key = 'gp_sources'",
    );
    try {
      await migrate();
      expect((await setting<Record<string, number>>('gp_sources'))?.play_divisor_hard).toBe(4);
    } finally {
      await exec(
        getPool(),
        "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.play_divisor_hard', ?) WHERE setting_key = 'gp_sources'",
        [before?.play_divisor_hard ?? 3],
      );
    }
  });
});
