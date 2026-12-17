import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { ConfigTarget, GameConfig, GameId } from '@bcq/shared';
import { scorePlay, withGameConfig } from '@bcq/shared';
import { createApp } from '../src/app';
import { closePool, exec, getPool, one, q } from '../src/db';
import { now } from '../src/lib/time';
import {
  clearConfigCache,
  firstVersion,
  liveConfig,
  publishDraft,
  saveDraft,
  type ConfigVersion,
} from '../src/modules/game-config/service';
import { limitSeconds, theoreticalMax } from '../src/modules/plays/service';
import { settings } from '../src/settings';
import {
  checkinToken,
  createStaff,
  paidSolo,
  playBody,
  resetClock,
  resetPlayerData,
  resetStaffData,
  setBangkokTime,
  snapshotStations,
  staffAgent,
} from './helpers';

const app = createApp();
const db = getPool();
let staffId = 0;
let restoreStations: () => Promise<void>;
let spotBackup: { id: number; lat: number | null; lng: number | null; active: number }[] = [];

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

async function publish(
  target: ConfigTarget,
  edit: (cfg: GameConfig) => void,
  effective: 'now' | 'midnight' = 'now',
): Promise<ConfigVersion> {
  const cfg = structuredClone((await liveConfig(db, target, now())).config);
  edit(cfg);
  const draft = await saveDraft(target, cfg, null, staffId, now());
  return publishDraft(target, draft.base_version_no, draft.revision, effective, null, staffId, now());
}

function block(cfg: GameConfig, game: GameId) {
  const b = cfg.difficulty[game];
  if (!b) throw new Error(`${game} block missing`);
  return b;
}

const checkinVersion = async (token: string) =>
  (await one<{ v: number | null }>(db, 'SELECT config_version_id AS v FROM checkins WHERE token = ?', [token]))?.v ??
  null;
const playVersion = async (id: number) =>
  (await one<{ v: number | null }>(db, 'SELECT config_version_id AS v FROM plays WHERE id = ?', [id]))?.v ?? null;

beforeAll(async () => {
  await resetPlayerData();
  await resetStaffData();
  restoreStations = await snapshotStations();
  staffId = await createStaff('test_pinning', 'correct-horse-battery');
  spotBackup = await q(db, 'SELECT id, lat, lng, active FROM explore_spots WHERE id = 2');
  await db.query('UPDATE explore_spots SET lat = NULL, lng = NULL, active = 1 WHERE id = 2');
});
beforeEach(async () => {
  setBangkokTime('10:00');
  await clearConfigTables();
});
afterEach(async () => {
  resetClock();
  await restoreStations();
});
afterAll(async () => {
  for (const r of spotBackup) {
    await db.query('UPDATE explore_spots SET lat = ?, lng = ?, active = ? WHERE id = ?', [
      r.lat,
      r.lng,
      r.active,
      r.id,
    ]);
  }
  await clearConfigTables();
  await resetPlayerData();
  await resetStaffData();
  await closePool();
});

describe('check-in and brief', () => {
  it('check-in stores the live version', async () => {
    const { agent } = await paidSolo(app);
    const token = await checkinToken(agent, 1);
    const v1 = await firstVersion(db, 'station-1');
    expect(await checkinVersion(token)).toBe(v1.id);
  });

  it('brief uses the check-in version', async () => {
    const { agent } = await paidSolo(app, { mode: 'easy' });
    const first = await checkinToken(agent, 2);
    const v1 = await firstVersion(db, 'station-2');
    const old = block(v1.config, 'leafseeker').easy.seconds;
    const fresh = old === 120 ? 150 : 120;
    const v2 = await publish('station-2', (c) => {
      block(c, 'leafseeker').easy.seconds = fresh;
    });
    expect(await checkinVersion(first)).toBe(v1.id);

    const pinned = (await agent.get('/api/stations/2/brief').expect(200)).body;
    expect(pinned.params.seconds).toBe(old);
    expect(pinned.config_version).toBe(1);

    const other = await paidSolo(app, { mode: 'easy' });
    const live = (await other.agent.get('/api/stations/2/brief').expect(200)).body;
    expect(live.params.seconds).toBe(fresh);
    expect(live.config_version).toBe(2);

    const second = await checkinToken(agent, 2);
    expect(await checkinVersion(second)).toBe(v2.id);
    const after = (await agent.get('/api/stations/2/brief').expect(200)).body;
    expect(after.params.seconds).toBe(fresh);
    expect(after.config_version).toBe(2);
  });
  it('brief names the game of the pinned version even when stations.game_type says otherwise', async () => {
    const { agent } = await paidSolo(app);
    const token = await checkinToken(agent, 1);
    const v1 = await firstVersion(db, 'station-1');
    expect(v1.config.game).toBe('pitcher');
    await db.query("UPDATE stations SET game_type = 'leafseeker' WHERE id = 1");
    try {
      const brief = (await agent.get('/api/stations/1/brief').expect(200)).body;
      expect(brief.station.game).toBe('pitcher');
      expect(brief.config_version).toBe(1);
      const r = await agent.post('/api/plays').send(playBody(token, brief.station.game, { rawScore: 500 }));
      expect(r.status).toBe(200);
      expect(await playVersion(r.body.play_id)).toBe(v1.id);
    } finally {
      await db.query("UPDATE stations SET game_type = 'pitcher' WHERE id = 1");
    }
  });
});

describe('POST /plays', () => {
  it('play keeps the check-in version', async () => {
    const { agent } = await paidSolo(app);
    const first = await checkinToken(agent, 1);
    const v1 = await firstVersion(db, 'station-1');
    const v2 = await publish('station-1', (c) => {
      const rule = c.step_rules.pitcher;
      if (rule?.type !== 'thresholds') throw new Error('pitcher thresholds missing');
      rule.thresholds.medium = rule.thresholds.medium.map((n) => n * 2);
    });
    const raw = { rawScore: 2000 };
    const kept = await agent
      .post('/api/plays')
      .send(playBody(first, 'pitcher', raw))
      .expect(200);
    expect(kept.body.step).toBe(10);
    expect(await playVersion(kept.body.play_id)).toBe(v1.id);

    const second = await checkinToken(agent, 1);
    const moved = await agent
      .post('/api/plays')
      .send(playBody(second, 'pitcher', raw))
      .expect(200);
    expect(moved.body.step).toBe(5);
    expect(await playVersion(moved.body.play_id)).toBe(v2.id);
  });

  it('check-in from before the deploy (no version) scores with the version live at its check-in time', async () => {
    const { agent } = await paidSolo(app);
    const token = await checkinToken(agent, 1);
    await db.query('UPDATE checkins SET config_version_id = NULL WHERE token = ?', [token]);
    const v1 = await firstVersion(db, 'station-1');
    await publish('station-1', (c) => {
      const rule = c.step_rules.pitcher;
      if (rule?.type !== 'thresholds') throw new Error('pitcher thresholds missing');
      rule.thresholds.medium = rule.thresholds.medium.map((n) => n * 2);
    });
    const r = await agent
      .post('/api/plays')
      .send(playBody(token, 'pitcher', { rawScore: 2000 }))
      .expect(200);
    expect(r.body.step).toBe(10);
    expect(await playVersion(r.body.play_id)).toBe(v1.id);
  });

  it('fallback play checks the pinned fallback', async () => {
    const { agent } = await paidSolo(app);
    const first = await checkinToken(agent, 9);
    const v1 = await firstVersion(db, 'station-9');
    const old = v1.config.fallback_game;
    if (old === null) throw new Error('station 9 has no fallback');
    const fresh: GameId = old === 'fb_spotdiff' ? 'fb_orchidmatch' : 'fb_spotdiff';
    const v2 = await publish('station-9', (c) => {
      c.fallback_game = fresh;
    });
    expect(v2.config.fallback_game).toBe(fresh);

    const pinned = (await agent.get('/api/stations/9/brief').expect(200)).body;
    expect(pinned.station.fallback_game).toBe(old);
    expect(pinned.fallback_params).toEqual(block(v1.config, old).medium);

    const mismatch = await agent
      .post('/api/plays')
      .send(playBody(first, 'pollinator', { rawScore: 5 }, { is_fallback: true }))
      .expect(400);
    expect(mismatch.body.error).toMatchObject({ code: 'GAME_MISMATCH', details: { game: 'pollinator' } });
    expect(mismatch.body.error.details.fallbacks).toEqual([old]);
    const notPinned = await agent
      .post('/api/plays')
      .send(playBody(first, fresh, { rawScore: 5 }, { is_fallback: true }))
      .expect(400);
    expect(notPinned.body.error).toMatchObject({ code: 'GAME_MISMATCH', details: { fallbacks: [old] } });

    const kept = await agent
      .post('/api/plays')
      .send(playBody(first, old, { rawScore: 5 }, { is_fallback: true }))
      .expect(200);
    expect(await playVersion(kept.body.play_id)).toBe(v1.id);

    const second = await checkinToken(agent, 9);
    const after = (await agent.get('/api/stations/9/brief').expect(200)).body;
    expect(after.station.fallback_game).toBe(fresh);
    const mismatch2 = await agent
      .post('/api/plays')
      .send(playBody(second, 'pollinator', { rawScore: 5 }, { is_fallback: true }))
      .expect(400);
    expect(mismatch2.body.error.details.fallbacks).toEqual([fresh]);
    const stale = await agent
      .post('/api/plays')
      .send(playBody(second, old, { rawScore: 5 }, { is_fallback: true }))
      .expect(400);
    expect(stale.body.error).toMatchObject({ code: 'GAME_MISMATCH', details: { fallbacks: [fresh] } });
    const moved = await agent
      .post('/api/plays')
      .send(playBody(second, fresh, { rawScore: 5 }, { is_fallback: true }))
      .expect(200);
    expect(await playVersion(moved.body.play_id)).toBe(v2.id);
  });

  it('a fallback in the station options but not pinned is refused; the pinned one scores with pinned params', async () => {
    if ((await firstVersion(db, 'station-9')).config.fallback_game !== 'fb_orchidmatch') {
      await publish('station-9', (c) => {
        c.fallback_game = 'fb_orchidmatch';
      });
    }
    const pinned = await liveConfig(db, 'station-9', now());
    const { agent } = await paidSolo(app);
    const token = await checkinToken(agent, 9);
    const params = block(pinned.config, 'fb_orchidmatch').medium;
    const moved = await publish('station-9', (c) => {
      block(c, 'fb_orchidmatch').medium.seconds = params.seconds === 30 ? 60 : 30;
    });

    const quiz = await agent
      .post('/api/plays')
      .send(playBody(token, 'fb_quiz', { rawScore: 10 }, { is_fallback: true, duration_ms: 60_000 }))
      .expect(400);
    expect(quiz.body.error).toMatchObject({ code: 'GAME_MISMATCH', details: { fallbacks: ['fb_orchidmatch'] } });

    const raw = { rawScore: Number(params.pairs), extra: { pairsFound: Number(params.pairs), flips: 0, seconds: 50 } };
    const s = await settings();
    const stepWith = (v: ConfigVersion) =>
      scorePlay('fb_orchidmatch', { ...raw, durationMs: 60_000 }, 'medium', 'hero', withGameConfig(s, v.config)).step;
    expect(stepWith(pinned)).not.toBe(stepWith(moved));
    const r = await agent
      .post('/api/plays')
      .send(playBody(token, 'fb_orchidmatch', raw, { is_fallback: true, duration_ms: 60_000 }))
      .expect(200);
    expect(r.body.step).toBe(stepWith(pinned));
    expect(await playVersion(r.body.play_id)).toBe(pinned.id);
  });
});

describe('station views', () => {
  it('fallback comes from the version', async () => {
    const v1 = await firstVersion(db, 'station-9');
    const old = v1.config.fallback_game;
    const fresh: GameId = old === 'fb_spotdiff' ? 'fb_orchidmatch' : 'fb_spotdiff';
    await publish(
      'station-9',
      (c) => {
        c.fallback_game = fresh;
      },
      'midnight',
    );
    const admin = await staffAgent(app, 'test_pinning_admin');
    const fallbackOf = async () => {
      const pub = (await request(app).get('/api/stations').expect(200)).body as { id: number; fallback_game: string }[];
      const adm = (await admin.get('/api/admin/stations').expect(200)).body as { id: number; fallback_game: string }[];
      return [pub.find((x) => x.id === 9)?.fallback_game, adm.find((x) => x.id === 9)?.fallback_game];
    };
    expect(await fallbackOf()).toEqual([old, old]);
    setBangkokTime('23:59');
    expect(await fallbackOf()).toEqual([old, old]);
    setBangkokTime('00:00', '2027-01-16');
    expect(await fallbackOf()).toEqual([fresh, fresh]);
  });
});

describe('explorer', () => {
  it('explorer clamps old start time', async () => {
    const { agent, runId } = await paidSolo(app);
    const started = new Date(now().getTime() - 4 * 24 * 3600_000);
    await db.query('UPDATE runs SET started_at = ? WHERE id = ?', [started, runId]);
    const v1 = await firstVersion(db, 'explorer');
    const v2 = await publish('explorer', (c) => {
      const lens = block(c, 'explorer_lens');
      lens.medium.hold_s = lens.medium.hold_s === 2 ? 1.5 : 2;
    });
    let seq = 0;
    const body = () => ({
      game_type: 'explorer_lens',
      raw: { rawScore: 3, durationMs: 20_000, extra: { shots: [1, 1, 1] } },
      duration_ms: 20_000,
      events_digest: { taps: 3, maxTapsPerSecond: 1 },
      client_started_at: new Date(now().getTime() - 3 * 24 * 3600_000).toISOString(),
      client_play_id: `test-pin-explore-${Date.now().toString(36)}-${++seq}`,
      lat: null,
      lng: null,
      accuracy: null,
    });

    const soon = await agent.post('/api/explore/2/plays').send(body()).expect(200);
    expect(await playVersion(soon.body.play_id)).toBe(v1.id);

    setBangkokTime('12:30');
    const later = await agent.post('/api/explore/2/plays').send(body()).expect(200);
    expect(await playVersion(later.body.play_id)).toBe(v2.id);
  });
});

describe('AdminReview', () => {
  it('review uses version 1 for pre-migration plays', async () => {
    const { me, runId } = await paidSolo(app);
    const v1 = await firstVersion(db, 'station-5');
    const old = block(v1.config, 'pipes').medium.seconds;
    const v2 = await publish('station-5', (c) => {
      block(c, 'pipes').medium.seconds = old === 60 ? 90 : 60;
    });
    const insert = async (versionId: number | null) => {
      const r = await exec(
        db,
        `INSERT INTO plays (user_id, run_id, station_id, game_type, play_mode, play_date, attempt_no, raw_score, step, atk,
                            tier, duration_ms, flagged, flag_reason, review_status, config_version_id)
         VALUES (?, ?, 5, 'pipes', 'medium', '2027-01-15', 1, 5, 10, 2000, 'legend', 1000, 1, 'too_fast', 'pending', ?)`,
        [me.id, runId, versionId],
      );
      return Number(r.insertId);
    };
    const legacy = await insert(null);
    const pinned = await insert(v2.id);
    const admin = await staffAgent(app, 'test_pinning_review');
    const items = (await admin.get('/api/admin/review/plays').expect(200)).body.items as {
      id: number;
      limit_seconds: number | null;
      theoretical_max: number | null;
    }[];
    const v1Params = block(v1.config, 'pipes').medium;
    const v2Params = block(v2.config, 'pipes').medium;
    expect(items.find((i) => i.id === legacy)).toMatchObject({
      limit_seconds: limitSeconds(v1Params),
      theoretical_max: theoreticalMax(v1.config.step_rules.pipes, v1Params),
    });
    expect(items.find((i) => i.id === pinned)).toMatchObject({
      limit_seconds: limitSeconds(v2Params),
      theoretical_max: theoreticalMax(v2.config.step_rules.pipes, v2Params),
    });
    expect(limitSeconds(v1Params)).not.toBe(limitSeconds(v2Params));
  });
});
