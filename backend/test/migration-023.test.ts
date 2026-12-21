import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { closePool, exec, getPool, one, q } from '../src/db';

afterAll(() => closePool());

const FILE = resolve(__dirname, '../../database/migrations/023_admin_rearrange.sql');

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

async function shape() {
  const columns = await q<{ c: string }>(
    getPool(),
    `SELECT CONCAT(TABLE_NAME, '.', COLUMN_NAME, ' ', COLUMN_TYPE, ' ', IS_NULLABLE) AS c
       FROM information_schema.COLUMNS
      WHERE TABLE_SCHEMA = DATABASE()
        AND ((TABLE_NAME = 'users' AND COLUMN_NAME = 'rename_notice_at')
          OR (TABLE_NAME = 'rewards' AND COLUMN_NAME IN ('file_url', 'deleted_at'))
          OR (TABLE_NAME = 'redemptions' AND COLUMN_NAME = 'file_url')
          OR TABLE_NAME = 'station_intro')
      ORDER BY TABLE_NAME, COLUMN_NAME`,
  );
  const indexes = await q<{ i: string }>(
    getPool(),
    `SELECT CONCAT(TABLE_NAME, '.', INDEX_NAME, '(', GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX), ')') AS i
       FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = DATABASE() AND INDEX_NAME IN ('ix_audit_action', 'ix_checkins_created', 'ix_plays_day', 'ix_redeem_status')
      GROUP BY TABLE_NAME, INDEX_NAME ORDER BY TABLE_NAME`,
  );
  return { columns: columns.map((r) => r.c), indexes: indexes.map((r) => r.i) };
}

describe('migration 023 (rearranged back office)', () => {
  it('leaves a database made from schema.sql and seed.sql as it is, also when it runs twice', async () => {
    const before = await shape();
    expect(before.columns).toHaveLength(9);
    expect(before.indexes).toEqual([
      'audit_log.ix_audit_action(action)',
      'checkins.ix_checkins_created(created_at)',
      'plays.ix_plays_day(play_date,station_id)',
      'redemptions.ix_redeem_status(status,redeemed_at)',
    ]);
    await migrate();
    await migrate();
    expect(await shape()).toEqual(before);
    const v = await one<{ n: number }>(getPool(), "SELECT COUNT(*) AS n FROM schema_version WHERE version = '1.0.22'");
    expect(Number(v?.n)).toBe(1);
  });

  it('marks the wallpaper reward by its name and never changes a kind staff already chose', async () => {
    const add = (name: string, kind: string | null) =>
      exec(getPool(), 'INSERT INTO rewards (name_th, cost_gp, active, sort_order, kind) VALUES (?, 100, 0, 99, ?)', [
        name,
        kind,
      ]);
    const ids = [
      (await add('วอลเปเปอร์ทดสอบ', null)).insertId,
      (await add('วอลเปเปอร์พิมพ์จริง', 'gift')).insertId,
      (await add('แก้วน้ำทดสอบ', null)).insertId,
    ];
    try {
      await migrate();
      const rows = await q<{ kind: string | null }>(getPool(), 'SELECT kind FROM rewards WHERE id IN (?) ORDER BY id', [
        ids,
      ]);
      expect(rows.map((r) => r.kind)).toEqual(['wallpaper', 'gift', null]);
    } finally {
      await exec(getPool(), 'DELETE FROM rewards WHERE id IN (?)', [ids]);
    }
  });

  it('a fresh install has the wallpaper reward marked', async () => {
    const r = await one<{ kind: string | null }>(
      getPool(),
      "SELECT kind FROM rewards WHERE name_th LIKE 'วอลเปเปอร์%' ORDER BY id LIMIT 1",
    );
    expect(r?.kind).toBe('wallpaper');
  });
});
