import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { AdminSettingsHistory, AdminSettingsResponse } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, getPool, json, q } from '../src/db';
import { excerpts } from '../src/modules/admin-finance/history';
import { reloadSettings } from '../src/settings';
import { resetStaffData, staffAgent, type Agent } from './helpers';

const app = createApp();
let staff: Agent;
let tester: Agent;
let before: { setting_key: string; setting_value: unknown }[];

async function restore() {
  for (const r of before)
    await getPool().query('UPDATE settings SET setting_value = ?, updated_by = NULL WHERE setting_key = ?', [
      JSON.stringify(json(r.setting_value, null)),
      r.setting_key,
    ]);
  await getPool().query('DELETE FROM settings_history');
  await reloadSettings();
}

beforeAll(async () => {
  await resetStaffData();
  staff = await staffAgent(app, 'test_history_staff', 'staff');
  tester = await staffAgent(app, 'test_history_tester', 'admin');
  before = await q(
    getPool(),
    "SELECT setting_key, setting_value FROM settings WHERE setting_key IN ('admin', 'legal_docs')",
  );
  await getPool().query('DELETE FROM settings_history');
});
afterEach(restore);
afterAll(async () => {
  await resetStaffData();
  await closePool();
});

type Values = Record<string, Record<string, unknown>>;

async function values(): Promise<Values> {
  return ((await tester.get('/api/admin/settings').expect(200)).body as AdminSettingsResponse).values as Values;
}
const put = (agent: Agent, changes: Values) => agent.put('/api/admin/settings').send({ changes }).expect(200);
const history = async (agent: Agent, query = '') =>
  (await agent.get(`/api/admin/settings/history${query}`).expect(200)).body as AdminSettingsHistory;

describe('settings history', () => {
  it('leaves the limit of the tester out for garden staff, also when it is the only change', async () => {
    const { admin } = await values();
    await put(tester, { admin: { ...admin, gp_adjust_max: 4321 } });
    await put(tester, { admin: { ...admin, gp_adjust_max: 5432, busy_players: 31 } });
    await put(staff, { admin: { ...admin, gp_adjust_max: 5432, busy_players: 32 } });

    const mine = await history(staff);
    expect(mine.total).toBe(2);
    expect(mine.rows.map((r) => r.new_value)).toEqual([
      { busy_players: 32, camera_issue_pct: 20, camera_issue_min_plays: 5 },
      { busy_players: 31, camera_issue_pct: 20, camera_issue_min_plays: 5 },
    ]);
    expect(JSON.stringify(mine)).not.toContain('gp_adjust_max');
    expect(await history(staff, '?key=admin')).toMatchObject({ total: 2 });

    const all = await history(tester);
    expect(all.total).toBe(3);
    expect(all.rows[2]?.new_value).toMatchObject({ gp_adjust_max: 4321 });
  });

  it('is paged, newest first', async () => {
    const { admin } = await values();
    for (const busy_players of [41, 42, 43]) await put(staff, { admin: { ...admin, busy_players } });
    const first = await history(staff, '?per_page=2');
    expect(first.rows.map((r) => (r.new_value as Record<string, unknown>).busy_players)).toEqual([43, 42]);
    expect(first).toMatchObject({ total: 3, page: 1, per_page: 2 });
    expect((await history(staff, '?per_page=2&page=2')).rows).toHaveLength(1);
  });

  it('sends a short piece of a long document around the changed words', async () => {
    const legal = (await values()).legal_docs as Values;
    const long = `${'ก'.repeat(5_000)} เดิม ${'ข'.repeat(5_000)}`;
    const next = long.replace('เดิม', 'ใหม่');
    const terms = (th: string) => ({ ...legal, terms: { ...legal.terms, body: { th } } });
    await put(staff, { legal_docs: terms(long) });
    await put(staff, { legal_docs: terms(next) });
    const [row] = (await history(staff)).rows;
    const body = (v: unknown) => (v as { terms: { body: { th: string } } }).terms.body.th;
    expect(body(row?.old_value)).toContain('เดิม');
    expect(body(row?.new_value)).toContain('ใหม่');
    expect(JSON.stringify(row).length).toBeLessThan(3_000);
  });
});

describe('excerpts', () => {
  it('keeps short values as they are', () => {
    const a = { x: 1, list: ['th', 'en'], text: 'สั้น', none: null };
    expect(excerpts(a, { ...a, x: 2 })).toEqual([a, { ...a, x: 2 }]);
    expect(excerpts(null, { a: 1 })).toEqual([null, { a: 1 }]);
  });

  it('cuts equal long texts to the same piece and different ones to different pieces', () => {
    const text = 'x'.repeat(1_000);
    const [same, sameToo] = excerpts(text, text) as [string, string];
    expect(same).toBe(sameToo);
    expect(same.length).toBeLessThan(140);
    const [short, longer] = excerpts(text, `${text}!`) as [string, string];
    expect(short).not.toBe(longer);
    expect(longer.endsWith('!')).toBe(true);
    const [gone, added] = excerpts({}, { note: text }) as [object, { note: string }];
    expect(gone).toEqual({});
    expect(added.note.length).toBeLessThan(140);
  });
});
