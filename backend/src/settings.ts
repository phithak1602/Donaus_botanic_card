// Business numbers live in the `settings` table (⚙). Cached in memory, reloaded when staff edit them.
import type { Settings, PublicSettings } from '@bcq/shared';
import { maxAtkByMode, validPlayZone } from '@bcq/shared';
import { getPool, json, q, type Db } from './db';
import { log } from './lib/log';

let cache: Settings | null = null;
let loadedAt = 0;

export async function loadSettings(db: Db = getPool()): Promise<Settings> {
  const rows = await q<{ setting_key: string; setting_value: unknown }>(db, 'SELECT setting_key, setting_value FROM settings');
  const s: Record<string, unknown> = {};
  for (const r of rows) s[r.setting_key] = json(r.setting_value, null);
  const required = ['atk_table', 'step_to_tier', 'gp_sources', 'difficulty', 'step_rules', 'prices', 'park_hours'];
  const missing = required.filter((k) => s[k] == null);
  if (missing.length) throw new Error(`settings table is missing: ${missing.join(', ')} (import database/seed.sql)`);
  cache = s as unknown as Settings;
  loadedAt = Date.now();
  log.info({ keys: rows.length }, 'settings loaded');
  return cache;
}

/** Current settings (loads once; call reloadSettings() after an admin edit). */
export async function settings(): Promise<Settings> {
  return cache ?? loadSettings();
}

export async function reloadSettings(): Promise<Settings> {
  cache = null;
  return loadSettings();
}

export function settingsLoadedAt() {
  return loadedAt;
}

export function tz(s: Settings) {
  return s.timezone || 'Asia/Bangkok';
}

export function publicSettings(s: Settings): PublicSettings {
  return {
    prices: s.prices,
    group_sizes: s.group_sizes,
    atk_table: s.atk_table,
    gp_rate: s.gp_rate,
    redeem: s.redeem,
    languages: s.languages,
    park_hours: s.park_hours,
    replays_per_day: s.replays_per_day,
    duel: s.duel,
    checkin_token_minutes: s.checkin_token_minutes,
    max_atk: maxAtkByMode(s.atk_table),
    gp_sources: {
      quiz: s.gp_sources.quiz,
      checkin: s.gp_sources.checkin,
      scan: s.gp_sources.scan,
      duel_win: s.gp_sources.duel_win,
      duel_daily_cap: s.gp_sources.duel_daily_cap,
    },
    free_play: s.payment?.free_play === true,
    play_zone: validPlayZone(s.play_zone),
  };
}
