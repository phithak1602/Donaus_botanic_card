// Direct access to the e2e database: reset player data between tests and read values the UI cannot show.
import mysql from 'mysql2/promise';

const DB = process.env.BCQ_FLOWS_DB ?? 'botanic_card_quest_e2e';
let pool: mysql.Pool | null = null;
export const db = () =>
  (pool ??= mysql.createPool({
    host: '127.0.0.1',
    user: 'root',
    password: '',
    database: DB,
    timezone: 'Z',
    connectionLimit: 2,
  }));

/** Tables with player activity (settings, seasons, stations, content stay). */
const PLAYER_TABLES = [
  'otp_codes',
  'order_refunds',
  'payment_events',
  'group_members',
  'player_groups',
  'gp_ledger',
  'plays',
  'checkins',
  'user_cards',
  'quiz_answers',
  'redemptions',
  'match_turns',
  'matches',
  'decks',
  'sign_scans',
  'leaderboard_entries',
  'name_reports',
  'runs',
  'orders',
  'users',
];

export async function resetPlayers() {
  const c = await db().getConnection();
  try {
    const [rows] = await c.query<any[]>('SHOW TABLES');
    const have = new Set(rows.map((r) => Object.values(r)[0] as string));
    await c.query('SET FOREIGN_KEY_CHECKS=0');
    for (const t of PLAYER_TABLES) if (have.has(t)) await c.query(`TRUNCATE TABLE \`${t}\``);
    await c.query('SET FOREIGN_KEY_CHECKS=1');
  } finally {
    c.release();
  }
}

export async function closeDb() {
  await pool?.end();
  pool = null;
}
