// Phase 0: config validation, DB connection in UTC, settings from the DB, health endpoint.
import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { loadConfig } from '../src/config';
import { createApp } from '../src/app';
import { closePool, getPool, one } from '../src/db';
import { loadSettings } from '../src/settings';

afterAll(() => closePool());

describe('config (.env + zod)', () => {
  it('stops with a message naming every missing key', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toThrow(/JWT_SECRET/);
    expect(() => loadConfig({ NODE_ENV: 'production' } as NodeJS.ProcessEnv)).toThrow(/DB_NAME/);
  });
  it('accepts the test environment', () => {
    expect(loadConfig(process.env).DB_NAME).toBe(process.env.DB_NAME);
  });
  it('refuses to keep the redeemed wallpapers inside the public uploads folder', () => {
    const env = { ...process.env, UPLOAD_DIR: './files' };
    for (const PRIVATE_DIR of ['./files', './files/private', './files/../files/x'])
      expect(() => loadConfig({ ...env, PRIVATE_DIR })).toThrow(/PRIVATE_DIR/);
    expect(loadConfig({ ...env, PRIVATE_DIR: './files-private' }).PRIVATE_DIR).toBe('./files-private');
    expect(loadConfig({ ...env, PRIVATE_DIR: undefined }).PRIVATE_DIR).toBe('./private-files');
  });
});

describe('database', () => {
  it('session time zone is UTC', async () => {
    const r = await one<{ tz: string }>(getPool(), 'SELECT @@session.time_zone AS tz');
    expect(r?.tz).toBe('+00:00');
  });
  it('reads all settings rows from the DB', async () => {
    const s = await loadSettings();
    expect(s.timezone).toBe('Asia/Bangkok');
    expect(s.atk_table.medium).toHaveLength(s.atk_table.steps.length);
    expect(Object.keys(s.difficulty)).toHaveLength(19);
  });
});

describe('schema', () => {
  it('schema has game config tables and version 1.0.16', async () => {
    const cols = await getPool().query(
      `SELECT TABLE_NAME AS t FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'config_version_id' AND TABLE_NAME IN ('checkins', 'plays')
       ORDER BY TABLE_NAME`,
    );
    expect((cols[0] as { t: string }[]).map((r) => r.t)).toEqual(['checkins', 'plays']);
    const tables = await getPool().query(
      `SELECT TABLE_NAME AS t FROM information_schema.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('game_config_versions', 'game_config_drafts')`,
    );
    expect((tables[0] as unknown[]).length).toBe(2);
    const v = await one<{ version: string }>(getPool(), "SELECT version FROM schema_version WHERE version = '1.0.16'");
    expect(v?.version).toBe('1.0.16');
  });
});

describe('http', () => {
  const app = createApp();
  it('GET /api/health → ok, db true, version', async () => {
    const r = await request(app).get('/api/health').expect(200);
    expect(r.body).toMatchObject({ ok: true, db: true });
    expect(typeof r.body.version).toBe('string');
  });
  it('GET /api/settings/public has prices, max ATK and check-in minutes, but no secrets', async () => {
    const r = await request(app).get('/api/settings/public').expect(200);
    expect(r.body.max_atk).toHaveProperty('hard');
    expect(r.body.checkin_token_minutes).toBe(30);
    expect(JSON.stringify(r.body)).not.toMatch(/qr_secret|password/i);
  });
  it('unknown API path → JSON 404 in the error format', async () => {
    const r = await request(app).get('/api/nope').expect(404);
    expect(r.body.error.code).toBeTruthy();
  });
});
