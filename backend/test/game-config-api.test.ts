import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIG_TARGETS } from '@bcq/shared';
import type {
  AdminConfigDraft,
  AdminConfigVersion,
  AdminGameConfigDetail,
  AdminGameConfigListRow,
  GameConfig,
} from '@bcq/shared';
import { createApp } from '../src/app';
import { clearConfigCache } from '../src/modules/game-config/service';
import * as gameConfig from '../src/modules/game-config';
import { closePool, getPool, q } from '../src/db';
import { resetClock, resetStaffData, setBangkokTime, snapshotStations, staffAgent } from './helpers';
import type { Agent } from './helpers';

const app = createApp();
const db = getPool();
let restoreStations: () => Promise<void>;

async function clearConfigTables() {
  const conn = await db.getConnection();
  try {
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');
    await conn.query('TRUNCATE TABLE game_config_drafts');
    await conn.query('TRUNCATE TABLE game_config_versions');
    await conn.query('DELETE FROM plays');
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  } finally {
    conn.release();
  }
  clearConfigCache();
}

async function detail(agent: Agent, target: string): Promise<AdminGameConfigDetail> {
  return (await agent.get(`/api/admin/game-config/${target}`).expect(200)).body;
}

function edited(cfg: GameConfig, seconds: number): GameConfig {
  const copy = structuredClone(cfg);
  const block = copy.difficulty[copy.game];
  if (!block) throw new Error('main block missing');
  block.medium.seconds = seconds;
  return copy;
}

async function saveAndPublish(agent: Agent, target: string, seconds: number, effective: 'now' | 'midnight' = 'now') {
  const d = await detail(agent, target);
  const base = d.pending ?? d.live;
  const saved = await agent
    .put(`/api/admin/game-config/${target}/draft`)
    .send({ config: edited(base.config, seconds), revision: d.draft?.revision ?? null })
    .expect(200);
  return agent.post(`/api/admin/game-config/${target}/publish`).send({
    base_version_no: (saved.body as AdminConfigDraft).base_version_no,
    revision: (saved.body as AdminConfigDraft).revision,
    effective,
  });
}

beforeAll(async () => {
  restoreStations = await snapshotStations();
});
beforeEach(async () => {
  await clearConfigTables();
  await resetStaffData();
  setBangkokTime('10:00');
});
afterEach(async () => {
  vi.restoreAllMocks();
  resetClock();
  await restoreStations();
});
afterAll(async () => {
  await clearConfigTables();
  await resetStaffData();
  await closePool();
});

describe('game config admin api', () => {
  it('staff and admin can both publish', async () => {
    const staff = await staffAgent(app, 'test_gc_staff', 'staff');
    const r = await saveAndPublish(staff, 'station-2', 70);
    expect(r.status).toBe(200);
    const v = r.body as AdminConfigVersion;
    expect(v.version_no).toBe(2);
    expect(v.created_by_name).toBe('ทดสอบ test_gc_staff');
    expect(v.note).toBeNull();
    const admin = await staffAgent(app, 'test_gc_admin', 'admin');
    expect((await saveAndPublish(admin, 'station-3', 70)).status).toBe(200);
  });

  it('every route goes through canManageGameConfig', async () => {
    const admin = await staffAgent(app, 'test_gc_spy', 'admin');
    await saveAndPublish(admin, 'station-2', 70, 'midnight');
    const spy = vi.spyOn(gameConfig, 'canManageGameConfig').mockReturnValue(false);
    const t = '/api/admin/game-config';
    const answers = await Promise.all([
      admin.get(t),
      admin.get(`${t}/station-2`),
      admin.get(`${t}/station-2/versions`),
      admin.put(`${t}/station-2/draft`).send({}),
      admin.delete(`${t}/station-2/draft`),
      admin.post(`${t}/station-2/publish`).send({}),
      admin.post(`${t}/station-2/versions/1/reuse`).send({}),
      admin.post(`${t}/station-2/versions/2/cancel`).send({}),
    ]);
    for (const a of answers) {
      expect(a.status).toBe(403);
      expect(a.body.error.code).toBe('FORBIDDEN');
    }
    expect(spy).toHaveBeenCalledTimes(8);
  });

  it('list has 11 targets in order', async () => {
    const admin = await staffAgent(app, 'test_gc_list', 'staff');
    const rows = (await admin.get('/api/admin/game-config').expect(200)).body as AdminGameConfigListRow[];
    expect(rows.map((r) => r.target)).toEqual([...CONFIG_TARGETS]);
    expect(rows[0]).toMatchObject({
      target: 'station-1',
      live_version_no: 1,
      pending: null,
      has_draft: false,
      active: true,
    });
    expect(rows[10]).toMatchObject({
      target: 'explorer',
      game: 'explorer_lens',
      fallback_game: null,
      force_fallback: false,
    });
    await saveAndPublish(admin, 'station-4', 70, 'midnight');
    const live = await admin.get('/api/admin/game-config').expect(200);
    expect(live.body[3].pending).toMatchObject({ version_no: 2 });
    await admin
      .put('/api/admin/game-config/station-5/draft')
      .send({ config: edited((await detail(admin, 'station-5')).live.config, 80), revision: null })
      .expect(200);
    expect((await admin.get('/api/admin/game-config').expect(200)).body[4].has_draft).toBe(true);
  });

  it('detail carries live, pending, draft with warnings, specs, options, stats and card', async () => {
    const admin = await staffAgent(app, 'test_gc_detail', 'staff');
    const first = await detail(admin, 'station-2');
    expect(first.live).toMatchObject({ version_no: 1, source_version_no: null, cancelled_at: null });
    expect(first.pending).toBeNull();
    expect(first.draft).toBeNull();
    expect(first.specs[first.live.config.game]?.length).toBeGreaterThan(0);
    expect(first.fallback_options.length).toBeGreaterThan(0);
    expect(first.stats[1]).toEqual({});
    expect(first.card).toMatchObject({ complete: false });
    await saveAndPublish(admin, 'station-2', 70, 'midnight');
    const saved = await admin
      .put('/api/admin/game-config/station-2/draft')
      .send({ config: edited(first.live.config, 60), revision: null })
      .expect(200);
    expect(saved.body.revision).toBe(1);
    expect(Array.isArray(saved.body.warnings)).toBe(true);
    const d = await detail(admin, 'station-2');
    expect(d.pending?.version_no).toBe(2);
    expect(d.draft).toMatchObject({ revision: 1, updated_by_name: 'ทดสอบ test_gc_detail' });
    const ex = await detail(admin, 'explorer');
    expect(ex.card).toBeNull();
    expect(ex.name_th).toBe('โหมดสำรวจ');
  });

  it('bad target → 404 TARGET_NOT_FOUND', async () => {
    const admin = await staffAgent(app, 'test_gc_404', 'staff');
    for (const r of [
      admin.get('/api/admin/game-config/station-99'),
      admin.get('/api/admin/game-config/nope/versions'),
      admin.put('/api/admin/game-config/station-0/draft').send({}),
      admin.delete('/api/admin/game-config/x/draft'),
      admin.post('/api/admin/game-config/x/publish').send({}),
      admin.post('/api/admin/game-config/x/versions/1/reuse').send({}),
      admin.post('/api/admin/game-config/x/versions/1/cancel').send({}),
    ]) {
      const a = await r;
      expect(a.status).toBe(404);
      expect(a.body.error.code).toBe('TARGET_NOT_FOUND');
    }
  });

  it('versions are paged', async () => {
    const admin = await staffAgent(app, 'test_gc_page', 'staff');
    await detail(admin, 'station-1');
    for (let i = 0; i < 24; i += 1) {
      const r = await admin
        .post('/api/admin/game-config/station-1/versions/1/reuse')
        .send({ effective: 'now', note: `ครั้งที่ ${i}` });
      expect(r.status).toBe(200);
    }
    const first = (await admin.get('/api/admin/game-config/station-1/versions').expect(200)).body;
    expect(first.versions).toHaveLength(20);
    expect(first.versions[0].version_no).toBe(25);
    expect(first.versions[0].source_version_no).toBe(1);
    expect(first.has_more).toBe(true);
    const next = (await admin.get('/api/admin/game-config/station-1/versions?before=6&limit=50').expect(200)).body;
    expect(next.versions.map((v: AdminConfigVersion) => v.version_no)).toEqual([5, 4, 3, 2, 1]);
    expect(next.has_more).toBe(false);
    await admin.get('/api/admin/game-config/station-1/versions?limit=51').expect(400);
  });

  it('note is trimmed, empty becomes null, over 255 chars is rejected', async () => {
    const admin = await staffAgent(app, 'test_gc_note', 'staff');
    await detail(admin, 'station-1');
    const a = await admin
      .post('/api/admin/game-config/station-1/versions/1/reuse')
      .send({ effective: 'now', note: '   ' })
      .expect(200);
    expect(a.body.note).toBeNull();
    const b = await admin
      .post('/api/admin/game-config/station-1/versions/1/reuse')
      .send({ effective: 'now', note: '  ปรับ  ' })
      .expect(200);
    expect(b.body.note).toBe('ปรับ');
    await admin
      .post('/api/admin/game-config/station-1/versions/1/reuse')
      .send({ effective: 'now', note: 'x'.repeat(256) })
      .expect(400);
    const c = await admin
      .post('/api/admin/game-config/station-1/versions/1/reuse')
      .send({ effective: 'now', note: `  ${'ก'.repeat(255)}  ` })
      .expect(200);
    expect(c.body.note).toBe('ก'.repeat(255));
    const d = await detail(admin, 'station-1');
    const draft = await admin
      .put('/api/admin/game-config/station-1/draft')
      .send({ config: edited(d.live.config, 70), revision: null })
      .expect(200);
    await admin
      .post('/api/admin/game-config/station-1/publish')
      .send({
        base_version_no: draft.body.base_version_no,
        revision: draft.body.revision,
        effective: 'now',
        note: 'x'.repeat(256),
      })
      .expect(400);
  });

  it('publish without the revision the caller saw is refused, and a stale one answers DRAFT_CHANGED', async () => {
    const admin = await staffAgent(app, 'test_gc_rev', 'staff');
    const live = (await detail(admin, 'station-6')).live.config;
    const r1 = await admin
      .put('/api/admin/game-config/station-6/draft')
      .send({ config: edited(live, 70), revision: null })
      .expect(200);
    const r2 = await admin
      .put('/api/admin/game-config/station-6/draft')
      .send({ config: edited(live, 80), revision: r1.body.revision })
      .expect(200);
    await admin
      .post('/api/admin/game-config/station-6/publish')
      .send({ base_version_no: 1, effective: 'now' })
      .expect(400);
    const stale = await admin
      .post('/api/admin/game-config/station-6/publish')
      .send({ base_version_no: 1, revision: r1.body.revision, effective: 'now' })
      .expect(409);
    expect(stale.body.error.code).toBe('DRAFT_CHANGED');
    expect(stale.body.error.details.draft).toMatchObject({ revision: r2.body.revision });
    expect((await detail(admin, 'station-6')).live.version_no).toBe(1);
  });

  it('a draft that switches to a fallback the base lacks carries the reference block the server checks against', async () => {
    const admin = await staffAgent(app, 'test_gc_ref', 'staff');
    const one = structuredClone((await detail(admin, 'station-1')).live.config);
    const quiz = one.difficulty.fb_quiz;
    if (!quiz) throw new Error('fb_quiz block missing');
    for (const m of ['easy', 'medium', 'hard'] as const) quiz[m] = { ...quiz[m], questions: 5 };
    await db.query(`UPDATE game_config_versions SET config = ? WHERE target = 'station-1' AND version_no = 1`, [
      JSON.stringify({ ...one, step_rules: { ...one.step_rules, fb_quiz: { max: 5, type: 'count' } } }),
    ]);
    clearConfigCache();
    const two = (await detail(admin, 'station-2')).live.config;
    expect(two.fallback_game).not.toBe('fb_quiz');
    const cfg: GameConfig = structuredClone(two);
    const old = cfg.fallback_game;
    if (old) {
      delete cfg.difficulty[old];
      delete cfg.step_rules[old];
    }
    cfg.fallback_game = 'fb_quiz';
    cfg.difficulty.fb_quiz = {
      easy: { seconds_each: quiz.easy.seconds_each ?? null, choices: quiz.easy.choices ?? 3, questions: 5 },
      medium: { seconds_each: quiz.medium.seconds_each ?? null, choices: quiz.medium.choices ?? 4, questions: 5 },
      hard: { seconds_each: quiz.hard.seconds_each ?? null, choices: quiz.hard.choices ?? 4, questions: 5 },
    };
    cfg.step_rules.fb_quiz = { type: 'count', max: 5 };
    const saved = await admin.put('/api/admin/game-config/station-2/draft').send({ config: cfg, revision: null });
    expect(saved.status).toBe(200);
    const draft = saved.body as AdminConfigDraft;
    expect(draft.reference.fb_quiz).toEqual({ difficulty: quiz, step_rule: { type: 'count', max: 5 } });
    expect(draft.warnings).toEqual([]);
    const again = await admin
      .put('/api/admin/game-config/station-2/draft')
      .send({ config: draft.config, revision: draft.revision })
      .expect(200);
    expect((await detail(admin, 'station-2')).draft?.reference.fb_quiz?.step_rule).toEqual({ type: 'count', max: 5 });
    const v = await admin
      .post('/api/admin/game-config/station-2/publish')
      .send({ base_version_no: again.body.base_version_no, revision: again.body.revision, effective: 'now' });
    expect(v.status).toBe(200);
    expect((v.body as AdminConfigVersion).config.fallback_game).toBe('fb_quiz');
  });

  it('draft: bad shape 400, stale revision 409 DRAFT_CHANGED with draft, invalid value CONFIG_INVALID, discard', async () => {
    const admin = await staffAgent(app, 'test_gc_draft', 'staff');
    const live = (await detail(admin, 'station-3')).live.config;
    await admin
      .put('/api/admin/game-config/station-3/draft')
      .send({ config: { game: 'x' }, revision: null })
      .expect(400);
    const bad = edited(live, 99999);
    const invalid = await admin
      .put('/api/admin/game-config/station-3/draft')
      .send({ config: bad, revision: null })
      .expect(400);
    expect(invalid.body.error.code).toBe('CONFIG_INVALID');
    expect(invalid.body.error.details.issues.length).toBeGreaterThan(0);
    await admin
      .put('/api/admin/game-config/station-3/draft')
      .send({ config: edited(live, 70), revision: null })
      .expect(200);
    const stale = await admin
      .put('/api/admin/game-config/station-3/draft')
      .send({ config: edited(live, 75), revision: null })
      .expect(409);
    expect(stale.body.error.code).toBe('DRAFT_CHANGED');
    expect(stale.body.error.details.draft).toMatchObject({ revision: 1, updated_by_name: 'ทดสอบ test_gc_draft' });
    await admin.delete('/api/admin/game-config/station-3/draft').expect(200, { ok: true });
    expect((await detail(admin, 'station-3')).draft).toBeNull();
  });

  it('cancel a pending version; a second cancel answers NOT_PENDING', async () => {
    const admin = await staffAgent(app, 'test_gc_cancel', 'staff');
    expect((await saveAndPublish(admin, 'station-6', 70, 'midnight')).status).toBe(200);
    const done = await admin.post('/api/admin/game-config/station-6/versions/2/cancel').expect(200);
    expect(done.body.cancelled_at).not.toBeNull();
    const again = await admin.post('/api/admin/game-config/station-6/versions/2/cancel').expect(409);
    expect(again.body.error.code).toBe('NOT_PENDING');
    await admin.post('/api/admin/game-config/station-6/versions/9/cancel').expect(404);
  });

  it('stats count plays of the live version and the one before, and skip voided ones', async () => {
    const admin = await staffAgent(app, 'test_gc_stats', 'staff');
    expect((await saveAndPublish(admin, 'station-2', 70)).status).toBe(200);
    const ids = await q<{ id: number; version_no: number }>(
      db,
      "SELECT id, version_no FROM game_config_versions WHERE target = 'station-2' ORDER BY version_no",
    );
    const play = (versionId: number, mode: string, step: number, status: string) =>
      `(999999, 999999, 2, ${versionId}, 'leafseeker', 0, '${mode}', '2027-01-15', 1, 1, ${step}, 'common', 0, 1000, '${status}')`;
    const conn = await db.getConnection();
    try {
      await conn.query('SET FOREIGN_KEY_CHECKS = 0');
      await conn.query(
        `INSERT INTO plays (user_id, run_id, station_id, config_version_id, game_type, is_fallback, play_mode, play_date,
           attempt_no, raw_score, step, tier, gp_awarded, duration_ms, review_status) VALUES
         ${[
           play(ids[1]!.id, 'easy', 6, 'none'),
           play(ids[1]!.id, 'easy', 8, 'confirmed'),
           play(ids[1]!.id, 'easy', 0, 'voided'),
           play(ids[0]!.id, 'hard', 3, 'none'),
         ].join(',')}`,
      );
      await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    } finally {
      conn.release();
    }
    try {
      const d = await detail(admin, 'station-2');
      expect(d.stats[2]).toEqual({ easy: { plays: 2, avg_step: 7 } });
      expect(d.stats[1]).toEqual({ hard: { plays: 1, avg_step: 3 } });
    } finally {
      await db.query('DELETE FROM plays WHERE user_id = 999999');
    }
  });

  it('publish answers 409 VERSION_CHANGED with no stack text', async () => {
    const a = await staffAgent(app, 'test_gc_race_a', 'staff');
    const b = await staffAgent(app, 'test_gc_race_b', 'admin');
    const live = (await detail(a, 'station-4')).live.config;
    const sa = await a
      .put('/api/admin/game-config/station-4/draft')
      .send({ config: edited(live, 70), revision: null })
      .expect(200);
    await b.post('/api/admin/game-config/station-4/versions/1/reuse').send({ effective: 'now' }).expect(200);
    const r = await a
      .post('/api/admin/game-config/station-4/publish')
      .send({ base_version_no: sa.body.base_version_no, revision: sa.body.revision, effective: 'now' });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ error: { code: 'VERSION_CHANGED' } });
    expect(JSON.stringify(r.body)).not.toMatch(/\bat \S+\(|\.ts:\d+|node_modules|Error:/);
  });
});

describe('closed write paths', () => {
  it('PATCH /admin/stations/:id with fallback_game → 400 FALLBACK_MOVED; active and force_fallback still save', async () => {
    const admin = await staffAgent(app, 'test_gc_patch', 'staff');
    const r = await admin.patch('/api/admin/stations/10').send({ fallback_game: 'fb_lotusload' }).expect(400);
    expect(r.body.error.code).toBe('FALLBACK_MOVED');
    expect((await admin.patch('/api/admin/stations/10').send({ active: false }).expect(200)).body.active).toBe(false);
    expect(
      (await admin.patch('/api/admin/stations/10').send({ force_fallback: true }).expect(200)).body.force_fallback,
    ).toBe(true);
  });

  it('PUT /admin/settings with difficulty or step_rules → 400 SETTINGS_KEY_MOVED; other keys still save', async () => {
    const admin = await staffAgent(app, 'test_gc_settings', 'admin');
    const before = (await admin.get('/api/admin/settings').expect(200)).body.values;
    for (const key of ['difficulty', 'step_rules']) {
      const r = await admin
        .put('/api/admin/settings')
        .send({ changes: { [key]: before[key] } })
        .expect(400);
      expect(r.body.error.code).toBe('SETTINGS_KEY_MOVED');
    }
    await admin
      .put('/api/admin/settings')
      .send({ changes: { difficulty: before.difficulty, languages: before.languages } })
      .expect(400);
    await admin
      .put('/api/admin/settings')
      .send({ changes: { languages: before.languages } })
      .expect(200);
  });
});
