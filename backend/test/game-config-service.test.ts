import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CONFIG_TARGETS, zonedTimeToUtc } from '@bcq/shared';
import type { ConfigTarget, GameConfig } from '@bcq/shared';
import { closePool, getPool, json, one, q } from '../src/db';
import { AppError } from '../src/lib/errors';
import { now } from '../src/lib/time';
import { loadSettings, reloadSettings } from '../src/settings';
import {
  cancelVersion,
  clearConfigCache,
  discardDraft,
  firstVersion,
  getDraft,
  liveConfig,
  pendingVersion,
  publishDraft,
  reuseVersion,
  saveDraft,
  versionById,
} from '../src/modules/game-config/service';
import { createStaff, resetClock, resetStaffData, setBangkokTime, snapshotStations, TEST_DAY } from './helpers';

const db = getPool();
let staffId = 0;
let restoreStations: () => Promise<void>;
let savedDifficulty = '';

async function clearConfigTables() {
  const conn = await db.getConnection();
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

async function rejection(p: Promise<unknown>): Promise<AppError> {
  try {
    await p;
  } catch (e) {
    if (e instanceof AppError) return e;
    throw e;
  }
  throw new Error('expected an AppError');
}

async function versionCount(target: ConfigTarget): Promise<number> {
  const r = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM game_config_versions WHERE target = ?', [target]);
  return Number(r?.n ?? 0);
}

async function editedConfig(target: ConfigTarget, seconds = 90): Promise<GameConfig> {
  const v = await liveConfig(db, target, now());
  const cfg = structuredClone(v.config);
  const block = cfg.difficulty[cfg.game];
  if (!block) throw new Error('main game block missing');
  block.medium.seconds = seconds;
  return cfg;
}

async function draftConfig(target: ConfigTarget, seconds: number): Promise<GameConfig> {
  if (target !== 'explorer') return editedConfig(target, seconds);
  const cfg = structuredClone((await liveConfig(db, target, now())).config);
  const lens = cfg.difficulty.explorer_lens;
  if (!lens) throw new Error('explorer_lens block missing');
  lens.medium.hold_s = lens.medium.hold_s === 2 ? 1.5 : 2;
  return cfg;
}

async function publishEdit(target: ConfigTarget, effective: 'now' | 'midnight', seconds = 90) {
  const draft = await saveDraft(target, await editedConfig(target, seconds), null, staffId, now());
  return publishDraft(target, draft.base_version_no, draft.revision, effective, null, staffId, now());
}

const bangkok = (time: string, date = TEST_DAY) => zonedTimeToUtc(date, time, 'Asia/Bangkok');

beforeAll(async () => {
  restoreStations = await snapshotStations();
  const r = await one<{ setting_value: unknown }>(
    db,
    "SELECT setting_value FROM settings WHERE setting_key = 'difficulty'",
  );
  savedDifficulty = JSON.stringify(json(r?.setting_value, null));
});
beforeEach(async () => {
  await clearConfigTables();
  await resetStaffData();
  staffId = await createStaff('test_cfg_staff', 'correct-horse-battery', 'staff');
  setBangkokTime('10:00');
});
afterEach(async () => {
  resetClock();
  await restoreStations();
  await db.query("UPDATE settings SET setting_value = ? WHERE setting_key = 'difficulty'", [savedDifficulty]);
  await reloadSettings();
});
afterAll(async () => {
  await clearConfigTables();
  await resetStaffData();
  await closePool();
});

describe('bootstrap', () => {
  it('bootstrap copies settings exactly', async () => {
    await db.query(
      "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.leafseeker.easy.seconds', 7) WHERE setting_key = 'difficulty'",
    );
    await db.query("UPDATE stations SET fallback_game = 'fb_quiz' WHERE id = 2");
    const s = await loadSettings(db);

    const v = await liveConfig(db, 'station-2', now());
    expect(v.version_no).toBe(1);
    expect(v.target).toBe('station-2');
    expect(v.note).toBe('ย้ายจากค่าเดิม');
    expect(v.created_by).toBeNull();
    expect(v.config.game).toBe('leafseeker');
    expect(v.config.fallback_game).toBe('fb_quiz');
    expect(v.config.difficulty.leafseeker?.easy.seconds).toBe(7);
    expect(v.config.difficulty).toEqual({ leafseeker: s.difficulty.leafseeker, fb_quiz: s.difficulty.fb_quiz });
    expect(v.config.step_rules).toEqual({ leafseeker: s.step_rules.leafseeker, fb_quiz: s.step_rules.fb_quiz });

    clearConfigCache();
    const again = await liveConfig(db, 'station-2', now());
    expect(again.id).toBe(v.id);
    expect(await versionCount('station-2')).toBe(1);
    expect((await firstVersion(db, 'station-2')).id).toBe(v.id);
  });

  it('version 1 is live for any past time', async () => {
    const v = await liveConfig(db, 'station-3', new Date('2020-06-01T00:00:00Z'));
    expect(v.version_no).toBe(1);
  });

  it('explorer bootstrap has no fallback', async () => {
    const v = await liveConfig(db, 'explorer', now());
    expect(v.config.game).toBe('explorer_lens');
    expect(v.config.fallback_game).toBeNull();
    expect(Object.keys(v.config.difficulty)).toEqual(['explorer_lens']);
    expect(Object.keys(v.config.step_rules)).toEqual(['explorer_lens']);
  });
});

describe('publish', () => {
  it('publish now becomes live at once', async () => {
    const before = now().getTime();
    const v2 = await publishEdit('station-1', 'now');
    expect(v2.version_no).toBe(2);
    expect(v2.created_by).toBe(staffId);
    expect(v2.effective_at.getTime()).toBeGreaterThanOrEqual(before);
    expect(v2.effective_at.getTime()).toBeLessThanOrEqual(now().getTime());
    const live = await liveConfig(db, 'station-1', now());
    expect(live.id).toBe(v2.id);
    expect(live.config.difficulty.pitcher?.medium.seconds).toBe(90);
    expect(await q(db, "SELECT target FROM game_config_drafts WHERE target = 'station-1'")).toEqual([]);
  });

  it('a cached version is only served inside the time it was live', async () => {
    const earlier = bangkok('09:00');
    await liveConfig(db, 'station-1', earlier);
    const v2 = await publishEdit('station-1', 'now');
    expect((await liveConfig(db, 'station-1', now())).id).toBe(v2.id);
    expect((await liveConfig(db, 'station-1', earlier)).version_no).toBe(1);
    expect((await liveConfig(db, 'station-1', now())).id).toBe(v2.id);
  });

  it('a draft can be read back and discarded', async () => {
    expect(await getDraft(db, 'station-1')).toBeNull();
    const saved = await saveDraft('station-1', await editedConfig('station-1'), null, staffId, now());
    expect(await getDraft(db, 'station-1')).toEqual(saved);
    expect(saved.updated_by).toBe(staffId);
    expect(await discardDraft('station-1')).toBe(true);
    expect(await getDraft(db, 'station-1')).toBeNull();
    expect(await discardDraft('station-1')).toBe(false);
    const e = await rejection(publishDraft('station-1', 1, 1, 'now', null, staffId, now()));
    expect(e.code).toBe('DRAFT_CHANGED');
  });

  it('publish midnight stays pending until 00:00 Bangkok', async () => {
    const v2 = await publishEdit('station-1', 'midnight');
    const midnight = bangkok('00:00', '2027-01-16');
    expect(v2.effective_at.toISOString()).toBe(midnight.toISOString());
    expect((await pendingVersion(db, 'station-1', now()))?.id).toBe(v2.id);
    expect((await liveConfig(db, 'station-1', now())).version_no).toBe(1);
    expect((await liveConfig(db, 'station-1', bangkok('23:59'))).version_no).toBe(1);
    expect((await liveConfig(db, 'station-1', midnight)).version_no).toBe(2);
    expect(await pendingVersion(db, 'station-1', midnight)).toBeNull();
  });

  it('second publish on the same base is refused', async () => {
    await publishEdit('station-1', 'now');
    await db.query(
      `INSERT INTO game_config_drafts (target, config, base_version_no, revision, updated_by, updated_at)
       VALUES ('station-1', ?, 1, 1, ?, ?)`,
      [JSON.stringify(await editedConfig('station-1', 120)), staffId, now()],
    );
    const e = await rejection(publishDraft('station-1', 1, 1, 'now', null, staffId, now()));
    expect(e.status).toBe(409);
    expect(e.code).toBe('VERSION_CHANGED');
    expect(await versionCount('station-1')).toBe(2);
  });

  it('a publish after another publish on the same base answers VERSION_CHANGED even with no draft left', async () => {
    const draft = await saveDraft('station-1', await editedConfig('station-1', 90), null, staffId, now());
    await publishDraft('station-1', 1, draft.revision, 'now', null, staffId, now());
    expect(await getDraft(db, 'station-1')).toBeNull();
    const e = await rejection(publishDraft('station-1', 1, draft.revision, 'now', null, staffId, now()));
    expect(e.status).toBe(409);
    expect(e.code).toBe('VERSION_CHANGED');
    expect(e.details).toEqual({ version_no: 2 });
    expect(await versionCount('station-1')).toBe(2);
  });

  it('publishing a draft revision the caller has not seen is refused', async () => {
    const d1 = await saveDraft('station-1', await editedConfig('station-1', 90), null, staffId, now());
    const d2 = await saveDraft('station-1', await editedConfig('station-1', 120), d1.revision, staffId, now());
    const e = await rejection(publishDraft('station-1', 1, d1.revision, 'now', null, staffId, now()));
    expect(e.status).toBe(409);
    expect(e.code).toBe('DRAFT_CHANGED');
    expect((e.details as { draft: { revision: number } }).draft.revision).toBe(d2.revision);
    expect(await versionCount('station-1')).toBe(1);
    expect((await getDraft(db, 'station-1'))?.revision).toBe(d2.revision);
  });

  it('discarding a draft waits for the station lock like every other write', async () => {
    await saveDraft('station-1', await editedConfig('station-1', 90), null, staffId, now());
    const conn = await db.getConnection();
    let settled = false;
    try {
      await conn.query('START TRANSACTION');
      await conn.query("SELECT id FROM game_config_versions WHERE target = 'station-1' AND version_no = 1 FOR UPDATE");
      const p = discardDraft('station-1').finally(() => {
        settled = true;
      });
      await new Promise((r) => setTimeout(r, 300));
      expect(settled).toBe(false);
      await conn.query('COMMIT');
      expect(await p).toBe(true);
    } finally {
      conn.release();
    }
    expect(await getDraft(db, 'station-1')).toBeNull();
  });

  it('first drafts saved at the same moment on different stations all succeed', async () => {
    const groups: ConfigTarget[][] = [
      ['station-1', 'station-3'],
      ['explorer', 'station-1'],
      ['station-1', 'station-10'],
      [...CONFIG_TARGETS],
    ];
    for (let round = 0; round < 5; round += 1) {
      for (const group of groups) {
        await db.query('DELETE FROM game_config_drafts');
        const cfgs = await Promise.all(group.map((t) => draftConfig(t, 90)));
        const done = await Promise.all(group.map((t, i) => saveDraft(t, cfgs[i], null, staffId, now())));
        expect(done.map((d) => d.target)).toEqual(group);
      }
    }
  });

  it('publishes at the same moment on different stations all succeed', async () => {
    const groups: ConfigTarget[][] = [
      ['station-1', 'station-10'],
      ['explorer', 'station-1'],
      ['station-1', 'station-3'],
      [...CONFIG_TARGETS],
    ];
    let seconds = 60;
    for (let round = 0; round < 3; round += 1) {
      for (const group of groups) {
        seconds += 5;
        const drafts = [];
        for (const t of group) drafts.push(await saveDraft(t, await draftConfig(t, seconds), null, staffId, now()));
        const out = await Promise.all(
          drafts.map((d) => publishDraft(d.target, d.base_version_no, d.revision, 'now', null, staffId, now())),
        );
        expect(out.map((v) => v.target)).toEqual(group);
      }
    }
  });

  it('concurrent writes on one station are serialized, never a server error', async () => {
    const cfg = await editedConfig('station-1');
    const drafts = await Promise.allSettled([
      saveDraft('station-1', cfg, null, staffId, now()),
      saveDraft('station-1', cfg, null, staffId, now()),
    ]);
    expect(drafts.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const draftErr = drafts.find((r) => r.status === 'rejected');
    expect(draftErr?.status === 'rejected' && draftErr.reason instanceof AppError && draftErr.reason.code).toBe(
      'DRAFT_CHANGED',
    );

    const published = await Promise.allSettled([
      publishDraft('station-1', 1, 1, 'now', null, staffId, now()),
      reuseVersion('station-1', 1, 'now', null, staffId, now()),
    ]);
    expect(published.every((r) => r.status === 'fulfilled' || r.reason instanceof AppError)).toBe(true);
    const nos = (
      await q<{ version_no: number }>(
        db,
        "SELECT version_no FROM game_config_versions WHERE target = 'station-1' ORDER BY version_no",
      )
    ).map((r) => Number(r.version_no));
    const done = published.filter((r) => r.status === 'fulfilled').length;
    expect(done).toBeGreaterThanOrEqual(1);
    expect(nos).toEqual(Array.from({ length: done + 1 }, (_, i) => i + 1));
  });

  it('draft revision mismatch is refused', async () => {
    const cfg = await editedConfig('station-1');
    const d1 = await saveDraft('station-1', cfg, null, staffId, now());
    expect(d1.revision).toBe(1);
    expect(d1.base_version_no).toBe(1);
    const d2 = await saveDraft('station-1', cfg, 1, staffId, now());
    expect(d2.revision).toBe(2);
    const e = await rejection(saveDraft('station-1', cfg, 1, staffId, now()));
    expect(e.status).toBe(409);
    expect(e.code).toBe('DRAFT_CHANGED');
    expect((e.details as { draft: { revision: number } }).draft.revision).toBe(2);
    const fresh = await rejection(saveDraft('station-1', cfg, null, staffId, now()));
    expect(fresh.code).toBe('DRAFT_CHANGED');
  });

  it('only one pending version', async () => {
    await publishEdit('station-1', 'midnight');
    const draft = await saveDraft('station-1', await editedConfig('station-1', 120), null, staffId, now());
    expect(draft.base_version_no).toBe(2);
    const e = await rejection(publishDraft('station-1', 2, draft.revision, 'midnight', null, staffId, now()));
    expect(e.status).toBe(409);
    expect(e.code).toBe('PENDING_EXISTS');
    expect(await versionCount('station-1')).toBe(2);
  });

  it('invalid draft is refused', async () => {
    const cfg = await editedConfig('station-1');
    const pitcher = cfg.difficulty.pitcher;
    if (!pitcher) throw new Error('pitcher block missing');
    pitcher.easy.seconds = 1;
    const e = await rejection(saveDraft('station-1', cfg, null, staffId, now()));
    expect(e.status).toBe(400);
    expect(e.code).toBe('CONFIG_INVALID');
    const issues = (e.details as { issues: { path: string }[] }).issues;
    expect(issues[0].path).toBe('difficulty.pitcher.easy.seconds');
    expect(await q(db, 'SELECT target FROM game_config_drafts')).toEqual([]);
  });

  it('the main game cannot change and the fallback must fit the station', async () => {
    const base = await editedConfig('station-1');
    const paths = async (cfg: GameConfig, target: ConfigTarget = 'station-1') => {
      const e = await rejection(saveDraft(target, cfg, null, staffId, now()));
      expect(e.code).toBe('CONFIG_INVALID');
      return (e.details as { issues: { path: string }[] }).issues.map((i) => i.path);
    };
    expect(await paths({ ...base, game: 'leafseeker' })).toContain('game');
    expect(await paths({ ...base, fallback_game: 'pitcher' })).toContain('fallback_game');
    expect(await paths({ ...base, fallback_game: null })).toContain('fallback_game');
    expect(await paths({ ...base, fallback_game: 'fb_frog' })).toContain('fallback_game');
    const explorer = structuredClone((await liveConfig(db, 'explorer', now())).config);
    expect(await paths({ ...explorer, fallback_game: 'fb_quiz' }, 'explorer')).toContain('fallback_game');
  });

  it('a new fallback game takes its values from a station that already uses it', async () => {
    const reference = await liveConfig(db, 'station-1', now());
    const cfg = structuredClone((await liveConfig(db, 'station-2', now())).config);
    cfg.fallback_game = 'fb_quiz';
    const draft = await saveDraft('station-2', cfg, null, staffId, now());
    expect(draft.config.fallback_game).toBe('fb_quiz');
    expect(draft.config.difficulty.fb_quiz).toEqual(reference.config.difficulty.fb_quiz);
    expect(draft.config.step_rules.fb_quiz).toEqual(reference.config.step_rules.fb_quiz);
    expect(Object.keys(draft.config.difficulty).sort()).toEqual(['fb_quiz', 'leafseeker']);
    expect(Object.keys(draft.config.step_rules).sort()).toEqual(['fb_quiz', 'leafseeker']);
  });

  it('a new fallback game keeps its locked values', async () => {
    const cfg = structuredClone((await liveConfig(db, 'station-2', now())).config);
    cfg.fallback_game = 'fb_quiz';
    const quiz = structuredClone((await liveConfig(db, 'station-1', now())).config.difficulty.fb_quiz);
    if (!quiz) throw new Error('fb_quiz block missing');
    quiz.easy.questions = 5;
    cfg.difficulty.fb_quiz = quiz;
    const step = (await liveConfig(db, 'station-1', now())).config.step_rules.fb_quiz;
    if (step) cfg.step_rules.fb_quiz = step;
    const e = await rejection(saveDraft('station-2', cfg, null, staffId, now()));
    expect(e.code).toBe('CONFIG_INVALID');
    expect((e.details as { issues: { path: string; code: string }[] }).issues).toContainEqual(
      expect.objectContaining({ path: 'difficulty.fb_quiz.easy.questions', code: 'locked' }),
    );
  });

  it('an old value outside the bounds can be kept in a draft', async () => {
    await db.query(
      "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.leafseeker.easy.seconds', 7) WHERE setting_key = 'difficulty'",
    );
    const cfg = await editedConfig('station-2');
    expect(cfg.difficulty.leafseeker?.easy.seconds).toBe(7);
    const draft = await saveDraft('station-2', cfg, null, staffId, now());
    expect(draft.config.difficulty.leafseeker?.easy.seconds).toBe(7);
    const v2 = await publishDraft('station-2', 1, draft.revision, 'now', null, staffId, now());
    expect(v2.config.difficulty.leafseeker?.easy.seconds).toBe(7);
  });

  it('publish writes audit', async () => {
    const v2 = await publishEdit('station-1', 'midnight');
    const rows = await q<{ actor_type: string; actor_id: number; target: string; payload: unknown }>(
      db,
      "SELECT actor_type, actor_id, target, payload FROM audit_log WHERE action = 'game_config_publish'",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actor_type: 'staff', actor_id: staffId, target: 'station-1' });
    expect(json(rows[0].payload, null)).toEqual({ version_no: 2, effective_at: v2.effective_at.toISOString() });
  });
});

describe('cancel and reuse', () => {
  it('cancel only before effective', async () => {
    const v2 = await publishEdit('station-1', 'midnight');
    const midnight = bangkok('00:00', '2027-01-16');
    const cancelled = await cancelVersion('station-1', 2, staffId, now());
    expect(cancelled.id).toBe(v2.id);
    expect(cancelled.cancelled_at).not.toBeNull();
    expect((await liveConfig(db, 'station-1', midnight)).version_no).toBe(1);
    expect(await pendingVersion(db, 'station-1', now())).toBeNull();

    const again = await rejection(cancelVersion('station-1', 2, staffId, now()));
    expect(again.status).toBe(409);
    expect(again.code).toBe('NOT_PENDING');
    const live = await rejection(cancelVersion('station-1', 1, staffId, now()));
    expect(live.code).toBe('NOT_PENDING');

    const audits = await q<{ target: string }>(db, "SELECT target FROM audit_log WHERE action = 'game_config_cancel'");
    expect(audits).toEqual([{ target: 'station-1' }]);
  });

  it('a cancelled pending version makes room for a new one', async () => {
    await publishEdit('station-1', 'midnight');
    await cancelVersion('station-1', 2, staffId, now());
    const v3 = await publishEdit('station-1', 'midnight', 120);
    expect(v3.version_no).toBe(3);
  });

  it('reuse copies config and keeps history', async () => {
    const v1 = await firstVersion(db, 'station-1');
    const v1Before = await versionById(db, v1.id);
    await publishEdit('station-1', 'now');
    const v3 = await reuseVersion('station-1', 1, 'now', 'กลับไปค่าเดิม', staffId, now());
    expect(v3.version_no).toBe(3);
    expect(v3.source_version_id).toBe(v1.id);
    expect(v3.note).toBe('กลับไปค่าเดิม');
    expect(v3.config).toEqual(v1.config);
    expect(await versionById(db, v1.id)).toEqual(v1Before);
    expect((await liveConfig(db, 'station-1', now())).id).toBe(v3.id);
    const audits = await q<{ payload: unknown }>(
      db,
      "SELECT payload FROM audit_log WHERE action = 'game_config_reuse'",
    );
    expect(audits).toHaveLength(1);
  });

  it('reuse of a version with old out-of-bounds values is allowed', async () => {
    await db.query(
      "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.leafseeker.easy.seconds', 7) WHERE setting_key = 'difficulty'",
    );
    const cfg = await editedConfig('station-2');
    const leaf = cfg.difficulty.leafseeker;
    if (!leaf) throw new Error('leafseeker block missing');
    leaf.easy.seconds = 60;
    const draft = await saveDraft('station-2', cfg, null, staffId, now());
    await publishDraft('station-2', draft.base_version_no, draft.revision, 'now', null, staffId, now());
    const v3 = await reuseVersion('station-2', 1, 'now', null, staffId, now());
    expect(v3.config.difficulty.leafseeker?.easy.seconds).toBe(7);
  });

  it('reuse is refused while a version is pending', async () => {
    await publishEdit('station-1', 'midnight');
    const e = await rejection(reuseVersion('station-1', 1, 'now', null, staffId, now()));
    expect(e.code).toBe('PENDING_EXISTS');
  });
});
