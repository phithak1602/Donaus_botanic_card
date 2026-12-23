import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Router } from 'express';
import type { AdminConfigDraft, AdminGameConfigDetail, AdminSettingsHistory, GameConfig } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, getPool, json, one, q } from '../src/db';
import { routers } from '../src/modules/all';
import { clearConfigCache } from '../src/modules/game-config/service';
import { reloadSettings } from '../src/settings';
import {
  paidSolo,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
  signUp,
  snapshotStations,
  staffAgent,
  type Agent,
} from './helpers';

type Method = 'get' | 'post' | 'put' | 'patch' | 'delete';
type Access = 'public' | 'everyone' | 'tester';

const ACCESS: Record<string, Access> = {
  'POST /admin/auth/login': 'public',
  'POST /admin/auth/logout': 'public',
  'GET /admin/me': 'everyone',
  'GET /admin/dashboard': 'everyone',
  'GET /admin/stats': 'everyone',
  'GET /admin/ranking': 'everyone',
  'GET /admin/today-players': 'everyone',

  'GET /admin/players': 'everyone',
  'GET /admin/players/summary': 'everyone',
  'GET /admin/players/:id': 'everyone',
  'POST /admin/players/:id/gp-adjust': 'everyone',
  'POST /admin/players/:id/temp-pin': 'everyone',
  'POST /admin/players/delete': 'everyone',
  'GET /admin/names/reported': 'everyone',
  'GET /admin/phone-pins': 'everyone',
  'POST /admin/phone-pins/reset': 'everyone',

  'GET /admin/review/counts': 'everyone',
  'GET /admin/review/summary': 'everyone',
  'GET /admin/review/done': 'everyone',
  'GET /admin/review/plays': 'everyone',
  'POST /admin/review/plays/:id': 'everyone',
  'GET /admin/review/names': 'everyone',
  'GET /admin/review/names/suggest': 'everyone',
  'POST /admin/review/names/:kind/:id': 'everyone',
  'GET /admin/feedback': 'everyone',
  'GET /admin/feedback/comments': 'everyone',

  'GET /admin/stations': 'everyone',
  'PATCH /admin/stations/:id': 'everyone',
  'GET /admin/stations/:id/content': 'everyone',
  'PUT /admin/stations/:id/content': 'everyone',
  'POST /admin/stations/:id/content/images': 'everyone',
  'POST /admin/stations/qr/rotate': 'everyone',
  'POST /admin/stations/:id/qr/rotate': 'everyone',
  'GET /admin/stations/qr-print': 'everyone',
  'POST /admin/stations/qr-print/printed': 'everyone',
  'GET /admin/explore-spots': 'everyone',
  'PATCH /admin/explore-spots/:id': 'everyone',
  'GET /admin/game-config': 'everyone',
  'GET /admin/game-config/:target': 'everyone',
  'GET /admin/game-config/:target/versions': 'everyone',
  'PUT /admin/game-config/:target/draft': 'everyone',
  'DELETE /admin/game-config/:target/draft': 'everyone',
  'POST /admin/game-config/:target/publish': 'everyone',
  'POST /admin/game-config/:target/versions/:no/reuse': 'everyone',
  'POST /admin/game-config/:target/versions/:no/cancel': 'everyone',

  'GET /admin/seasons': 'everyone',
  'POST /admin/seasons': 'everyone',
  'PATCH /admin/seasons/:id': 'everyone',
  'GET /admin/seasons/:id/stations': 'everyone',
  'PUT /admin/seasons/:id/stations/:stationId': 'everyone',
  'GET /admin/plants': 'everyone',
  'POST /admin/plants': 'everyone',
  'GET /admin/card-templates': 'everyone',
  'GET /admin/card-templates/:id': 'everyone',
  'PATCH /admin/card-templates/:id': 'everyone',
  'POST /admin/card-templates/:id/translation': 'everyone',
  'POST /admin/card-templates/:id/images': 'everyone',
  'DELETE /admin/card-templates/:id/images/:slot': 'everyone',

  'GET /admin/shops': 'everyone',
  'POST /admin/shops': 'everyone',
  'PATCH /admin/shops/:id': 'everyone',
  'GET /admin/shops/report.csv': 'everyone',
  'GET /admin/shops/stats': 'everyone',
  'POST /admin/shops/:id/staff': 'everyone',
  'PATCH /admin/shop-staff/:id': 'everyone',
  'POST /admin/shop-staff/:id/password': 'everyone',
  'GET /admin/bill-discount': 'everyone',
  'PUT /admin/bill-discount': 'everyone',
  'GET /admin/tree': 'everyone',
  'PUT /admin/tree': 'everyone',
  'GET /admin/rewards': 'everyone',
  'POST /admin/rewards': 'everyone',
  'PATCH /admin/rewards/:id': 'everyone',
  'DELETE /admin/rewards/:id': 'everyone',
  'POST /admin/rewards/:id/file': 'everyone',
  'POST /admin/rewards/:id/image': 'everyone',
  'DELETE /admin/rewards/:id/image': 'everyone',

  'GET /admin/settings': 'everyone',
  'PUT /admin/settings': 'everyone',
  'GET /admin/settings/history': 'everyone',

  'GET /admin/orders': 'tester',
  'GET /admin/orders/:id': 'tester',
  'POST /admin/orders/:id/refund': 'tester',
  'POST /admin/orders/:id/invoice-paid': 'tester',
  'GET /admin/refunds': 'tester',
  'GET /admin/refunds/candidates': 'tester',
  'GET /admin/finance/summary': 'tester',
  'GET /admin/export/:type.csv': 'tester',
};

interface RouteLayer {
  route?: { path: string | string[]; methods?: Record<string, boolean> };
  handle?: { stack?: RouteLayer[] };
}

function adminEndpoints(stack: RouteLayer[]): string[] {
  return stack.flatMap((layer) => {
    const nested = layer.handle?.stack ? adminEndpoints(layer.handle.stack) : [];
    const paths = layer.route ? [layer.route.path].flat() : [];
    const methods = Object.keys(layer.route?.methods ?? {}).map((m) => m.toUpperCase());
    return [...nested, ...paths.filter((p) => p.startsWith('/admin')).flatMap((p) => methods.map((m) => `${m} ${p}`))];
  });
}

const endpoints = [
  ...new Set(routers.flatMap((r: Router) => adminEndpoints(r.stack as unknown as RouteLayer[]))),
].sort();

const urlOf = (path: string) =>
  `/api${path}`
    .replace(':type', 'orders')
    .replace(':kind', 'user')
    .replace(':slot', 'gold')
    .replace(':target', 'station-99')
    .replace(':no', '999')
    .replace(/:\w+/g, '999999');

function callOf(agent: Agent | ReturnType<typeof request>, endpoint: string) {
  const [verb, path] = endpoint.split(' ') as [string, string];
  const method = verb.toLowerCase() as Method;
  const call = agent[method](urlOf(path));
  return method === 'get' ? call : call.send({});
}

const app = createApp();
let staff: Agent;
let tester: Agent;
let settingsBackup: { setting_key: string; setting_value: unknown }[] = [];
let restoreStations: () => Promise<void>;

async function clearConfigTables() {
  const conn = await getPool().getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    await conn.query('TRUNCATE TABLE game_config_drafts');
    await conn.query('TRUNCATE TABLE game_config_versions');
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
  clearConfigCache();
}

async function restoreSettings() {
  for (const r of settingsBackup) {
    await getPool().query('UPDATE settings SET setting_value = ? WHERE setting_key = ?', [
      JSON.stringify(json(r.setting_value, null)),
      r.setting_key,
    ]);
  }
  await getPool().query('TRUNCATE TABLE settings_history');
  await reloadSettings();
}

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
  await clearConfigTables();
  settingsBackup = await q(getPool(), 'SELECT setting_key, setting_value FROM settings');
  restoreStations = await snapshotStations();
  staff = await staffAgent(app, 'test_roles_staff', 'staff');
  tester = await staffAgent(app, 'test_roles_tester', 'admin');
});
afterEach(async () => {
  resetClock();
  await clearConfigTables();
});
afterAll(async () => {
  await restoreStations();
  await restoreSettings();
  await clearConfigTables();
  await resetPlayerData();
  await resetStaffData();
  await closePool();
});

describe('who may use which back office endpoint', () => {
  it('every endpoint has a row in the table and every row has an endpoint', () => {
    expect(endpoints).toEqual(Object.keys(ACCESS).sort());
  });

  const guarded = Object.entries(ACCESS).filter(([, access]) => access !== 'public');

  it.each(guarded)('%s refuses a visitor and a player', async (endpoint) => {
    const visitor = await callOf(request(app), endpoint);
    expect([visitor.status, visitor.body.error?.code]).toEqual([401, 'NO_SESSION']);
    const player = await callOf((await signUp(app)).agent, endpoint);
    expect([player.status, player.body.error?.code]).toEqual([401, 'NO_SESSION']);
  });

  it.each(guarded)('%s for garden staff: %s', async (endpoint, access) => {
    const r = await callOf(staff, endpoint);
    if (access === 'tester') expect([r.status, r.body.error?.code]).toEqual([403, 'ADMIN_ONLY']);
    else expect([401, 403, 500]).not.toContain(r.status);
  });

  it.each(guarded)('%s is open to the tester', async (endpoint) => {
    expect([401, 403, 500]).not.toContain((await callOf(tester, endpoint)).status);
  });
});

describe('player detail', () => {
  it('garden staff see the points of a player but no orders', async () => {
    setBangkokTime('10:00');
    const { me } = await paidSolo(app);
    expect((await tester.get(`/api/admin/players/${me.id}`).expect(200)).body.orders).toHaveLength(1);
    const seen = (await staff.get(`/api/admin/players/${me.id}`).expect(200)).body;
    expect(seen.orders).toEqual([]);
    expect(seen.ledger).toEqual(expect.any(Array));
  });
});

const STAFF_KEYS = ['admin', 'languages', 'legal_docs', 'rank_prizes', 'receipt'];

const stored = async (key: string) => {
  const r = await one<{ setting_value: unknown }>(
    getPool(),
    'SELECT setting_value FROM settings WHERE setting_key = ?',
    [key],
  );
  return json<Record<string, unknown>>(r?.setting_value, {});
};

const put = (agent: Agent, changes: Record<string, unknown>) => agent.put('/api/admin/settings').send({ changes });

describe('settings for garden staff', () => {
  afterEach(restoreSettings);

  it('show only the settings on their page', async () => {
    const mine = (await staff.get('/api/admin/settings').expect(200)).body;
    expect(Object.keys(mine.values).sort()).toEqual(STAFF_KEYS);
    expect(mine.meta.map((m: { key: string }) => m.key).sort()).toEqual(STAFF_KEYS);
    const all = (await tester.get('/api/admin/settings').expect(200)).body;
    expect(Object.keys(all.values)).toEqual(expect.arrayContaining(['gp_rate', 'prices', ...STAFF_KEYS]));
  });

  it('save languages and receipt texts, and answer without the other settings', async () => {
    const receipt = { ...(await stored('receipt')), footer_note: 'ขอบคุณที่มาเที่ยว' };
    const languages = { ...(await stored('languages')), enabled: ['th', 'en'], default: 'th', fallback: 'th' };
    const r = await put(staff, { receipt, languages }).expect(200);
    expect(Object.keys(r.body.values).sort()).toEqual(STAFF_KEYS);
    expect((await stored('receipt')).footer_note).toBe('ขอบคุณที่มาเที่ยว');
    expect((await stored('languages')).enabled).toEqual(['th', 'en']);
  });

  it.each([
    'gp_rate',
    'redeem',
    'gp_sources',
    'atk_table',
    'step_to_tier',
    'prices',
    'payment',
    'group_sizes',
    'duel_tiers',
    'timezone',
    'replays_per_day',
    'park_hours',
    'difficulty',
    'step_rules',
    'no_such_setting',
  ])('a request that holds %s saves nothing', async (key) => {
    const before = await stored('receipt');
    const r = await put(staff, { receipt: { ...before, footer_note: 'ไม่ควรบันทึก' }, [key]: 1 });
    expect([r.status, r.body.error.code]).toEqual([403, 'ADMIN_ONLY']);
    expect(await stored('receipt')).toEqual(before);
  });

  it('change only the crowd and camera alerts of the admin numbers', async () => {
    const admin = await stored('admin');
    await put(staff, { admin: { ...admin, busy_players: 77, camera_issue_pct: 45, camera_issue_min_plays: 6 } }).expect(
      200,
    );
    const saved = await stored('admin');
    expect(saved).toEqual({ ...admin, busy_players: 77, camera_issue_pct: 45, camera_issue_min_plays: 6 });

    const refused = await put(staff, { admin: { ...saved, busy_players: 5, gp_adjust_max: 999_999 } });
    expect([refused.status, refused.body.error.code]).toEqual([403, 'ADMIN_ONLY']);
    const { gp_adjust_max: _dropped, ...missing } = saved;
    expect((await put(staff, { admin: missing })).status).toBe(403);
    expect((await put(staff, { admin: null })).status).toBe(403);
    expect(await stored('admin')).toEqual(saved);

    await put(tester, { admin: { ...saved, gp_adjust_max: 4321 } }).expect(200);
    expect((await stored('admin')).gp_adjust_max).toBe(4321);
  });

  it('read a history without the changes of the other settings', async () => {
    const prices = await stored('prices');
    await put(tester, { prices: { ...prices, solo_adult: 131 } }).expect(200);
    await put(tester, { receipt: { ...(await stored('receipt')), footer_note: 'ใหม่' } }).expect(200);
    const mine = (await staff.get('/api/admin/settings/history').expect(200)).body as AdminSettingsHistory;
    expect(mine.rows.map((r) => r.key)).toEqual(['receipt']);
    expect(mine.total).toBe(1);
    expect((await staff.get('/api/admin/settings/history?key=receipt').expect(200)).body.total).toBe(1);
    const refused = await staff.get('/api/admin/settings/history?key=prices').expect(403);
    expect(refused.body.error.code).toBe('ADMIN_ONLY');
    expect((await tester.get('/api/admin/settings/history').expect(200)).body.total).toBe(2);
  });
});

const T = '/api/admin/game-config/station-3';

async function detail(): Promise<AdminGameConfigDetail> {
  return (await tester.get(T).expect(200)).body;
}

function withSeconds(cfg: GameConfig, seconds: number): GameConfig {
  const copy = structuredClone(cfg);
  copy.difficulty[copy.game]!.medium.seconds = seconds;
  return copy;
}

function withOtherRules(cfg: GameConfig): GameConfig {
  const copy = structuredClone(cfg);
  const rule = copy.step_rules[copy.game];
  if (rule?.type !== 'thresholds') throw new Error('station-3 should be scored by thresholds');
  const top = rule.thresholds.easy.length - 1;
  rule.thresholds.easy[top] = rule.thresholds.easy[top]! + 1;
  return copy;
}

const draft = (agent: Agent, config: GameConfig, revision: number | null = null) =>
  agent.put(`${T}/draft`).send({ config, revision });
const publish = (agent: Agent, d: AdminConfigDraft, effective: 'now' | 'midnight' = 'now') =>
  agent.post(`${T}/publish`).send({ base_version_no: d.base_version_no, revision: d.revision, effective });
const refusal = (r: { status: number; body: { error?: { code: string } } }) => [r.status, r.body.error?.code];

describe('score thresholds belong to the tester', () => {
  it('garden staff save and publish a new time limit with the same thresholds', async () => {
    setBangkokTime('10:00');
    const live = (await detail()).live.config;
    const d = (await draft(staff, withSeconds(live, 70)).expect(200)).body as AdminConfigDraft;
    await publish(staff, d).expect(200);
    expect((await detail()).live.config).toEqual(withSeconds(live, 70));
  });

  it('the order of the keys in the rules does not matter', async () => {
    const live = (await detail()).live.config;
    const flip = (v: unknown): unknown =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(
            Object.entries(v)
              .reverse()
              .map(([k, x]) => [k, flip(x)]),
          )
        : v;
    await draft(staff, { ...live, step_rules: flip(live.step_rules) as GameConfig['step_rules'] }).expect(200);
  });

  it('garden staff cannot save a draft with other thresholds', async () => {
    const live = (await detail()).live.config;
    expect(refusal(await draft(staff, withOtherRules(live)))).toEqual([403, 'ADMIN_ONLY']);
    expect((await detail()).draft).toBeNull();
    await draft(tester, withOtherRules(live)).expect(200);
  });

  it('garden staff cannot publish the draft in which the tester changed the thresholds', async () => {
    const live = (await detail()).live.config;
    const d = (await draft(tester, withOtherRules(live)).expect(200)).body as AdminConfigDraft;
    expect(refusal(await publish(staff, d))).toEqual([403, 'ADMIN_ONLY']);
    expect((await detail()).live.version_no).toBe(1);
    await publish(tester, d).expect(200);
  });

  it('garden staff cannot bring back a version with other thresholds, the tester can', async () => {
    const live = (await detail()).live.config;
    const d = (await draft(tester, withOtherRules(live)).expect(200)).body as AdminConfigDraft;
    await publish(tester, d).expect(200);
    expect(refusal(await staff.post(`${T}/versions/1/reuse`).send({ effective: 'now' }))).toEqual([403, 'ADMIN_ONLY']);
    await staff.post(`${T}/versions/2/reuse`).send({ effective: 'now' }).expect(200);
    await tester.post(`${T}/versions/1/reuse`).send({ effective: 'now' }).expect(200);
  });

  it('garden staff cannot cancel waiting thresholds, but can cancel a waiting time limit', async () => {
    setBangkokTime('10:00');
    const live = (await detail()).live.config;
    const rules = (await draft(tester, withOtherRules(live)).expect(200)).body as AdminConfigDraft;
    await publish(tester, rules, 'midnight').expect(200);
    expect(refusal(await staff.post(`${T}/versions/2/cancel`).send({}))).toEqual([403, 'ADMIN_ONLY']);
    await tester.post(`${T}/versions/2/cancel`).send({}).expect(200);
    const time = (await draft(staff, withSeconds(live, 70)).expect(200)).body as AdminConfigDraft;
    await publish(staff, time, 'midnight').expect(200);
    await staff.post(`${T}/versions/3/cancel`).send({}).expect(200);
  });
});
