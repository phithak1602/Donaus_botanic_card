// Runs before every server test file (vitest setupFiles). The seed opens the park 24 hours
// (settings.park_hours.always_open = true, migration 008), but most tests check the closing-time rules:
// runs / group codes end at 16:30 Bangkok, no purchase after close. So the test database runs with the hours on;
// the 24-hour tests (orders.test.ts "park open 24 hours") switch it on themselves and reload settings.
// The seed pairs any two decks in the random duel queue (match_atk_band_pct 100, migration 012); the tests keep the
// GDD's ±15 % so duel.test.ts still checks that the band keeps far decks apart.
// The seed plays free inside the greenhouse zone (migration 015); the tests run paid and without a zone, and the free
// play / zone tests (orders.test.ts, checkins.test.ts) switch them on themselves.
// Migration 026 boosts the game GP divisors for a while (1.7/1.7/1.9); the tests keep the seed's 3/8/8 so the GP they
// expect follows the rule, not the current promotion.
import mysql from 'mysql2/promise';
import { config } from '../src/config';

const c = config();
if (!/_test(_[a-z0-9]+)?$/.test(c.DB_NAME)) throw new Error('server tests run on a *_test database only');
const conn = await mysql.createConnection({
  host: c.DB_HOST,
  port: c.DB_PORT,
  user: c.DB_USER,
  password: c.DB_PASSWORD,
  database: c.DB_NAME,
});
try {
  await conn.query(
    "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.always_open', JSON_EXTRACT('false', '$')) WHERE setting_key = 'park_hours'",
  );
  await conn.query(
    "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.match_atk_band_pct', 15) WHERE setting_key = 'duel'",
  );
  await conn.query(
    "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.free_play', JSON_EXTRACT('false', '$')) WHERE setting_key = 'payment'",
  );
  await conn.query(
    "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.enabled', JSON_EXTRACT('false', '$')) WHERE setting_key = 'play_zone'",
  );
  await conn.query(
    "UPDATE settings SET setting_value = JSON_SET(setting_value, '$.play_divisor_hard', 3, '$.play_divisor_medium', 8, '$.play_divisor_easy', 8) WHERE setting_key = 'gp_sources'",
  );
} finally {
  await conn.end();
}
