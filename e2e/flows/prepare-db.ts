// Runs before the e2e API starts (playwright.flows.config.ts webServer command): opens the park all day in the
// e2e database so POST /orders never answers PARK_CLOSED, whatever the time the suite runs (the seed is already
// open 24 hours since migration 008; this also covers an e2e database whose hours were switched back on). The API caches
// settings at start, so this has to happen before it boots. teardown.ts puts the original hours back.
//   npx tsx e2e/flows/prepare-db.ts           (open all day)
//   npx tsx e2e/flows/prepare-db.ts --restore (original hours)
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDb, db } from './db';

export const ALL_DAY = { open: '00:00', close: '23:59', always_open: true };
const ORIG_FILE = fileURLToPath(new URL('./.park_hours.orig.json', import.meta.url));

async function current(): Promise<string | null> {
  const [rows] = await db().query<any[]>("SELECT setting_value FROM settings WHERE setting_key = 'park_hours'");
  if (!rows.length) return null;
  const v = rows[0].setting_value;
  return typeof v === 'string' ? v : JSON.stringify(v);
}

async function setHours(json: string) {
  await db().query("UPDATE settings SET setting_value = ? WHERE setting_key = 'park_hours'", [json]);
}

export async function openAllDay() {
  const now = await current();
  if (now == null) throw new Error('e2e database has no park_hours setting: import database/seed.sql into it first');
  const parsed = JSON.parse(now);
  // keep the first original we saw (a crashed run may have left the all-day hours in place)
  if (!(parsed.open === ALL_DAY.open && parsed.close === ALL_DAY.close) && !existsSync(ORIG_FILE))
    writeFileSync(ORIG_FILE, now);
  await setHours(JSON.stringify(ALL_DAY));
  await db().query("UPDATE settings SET setting_value = JSON_SET(setting_value, '$.free_play', JSON_EXTRACT('false', '$')) WHERE setting_key = 'payment'");
  await db().query("UPDATE settings SET setting_value = JSON_SET(setting_value, '$.enabled', JSON_EXTRACT('false', '$')) WHERE setting_key = 'play_zone'");
}

export async function restoreHours() {
  if (!existsSync(ORIG_FILE)) return;
  await setHours(readFileSync(ORIG_FILE, 'utf8'));
  rmSync(ORIG_FILE);
}

const same = (a: string, b: string) => resolve(a).toLowerCase() === resolve(b).toLowerCase();
if (process.argv[1] && same(fileURLToPath(import.meta.url), process.argv[1])) {
  const restore = process.argv.includes('--restore');
  (restore ? restoreHours() : openAllDay())
    .then(() => closeDb())
    .catch(async (e) => {
      console.error(e);
      await closeDb();
      process.exit(1);
    });
}
