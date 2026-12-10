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
