// mysql2 promise pool. All DATETIME values are UTC: timezone 'Z' + SET time_zone='+00:00' on every connection.
import mysql from 'mysql2/promise';
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { config } from './config';

let pool: Pool | null = null;

export function getPool(): Pool {
  if (pool) return pool;
  const c = config();
  pool = mysql.createPool({
    host: c.DB_HOST,
    port: c.DB_PORT,
    user: c.DB_USER,
    password: c.DB_PASSWORD,
    database: c.DB_NAME,
    connectionLimit: c.DB_POOL_SIZE,
    timezone: 'Z',
    charset: 'utf8mb4_unicode_ci',
    dateStrings: false,
    decimalNumbers: true,
    supportBigNumbers: true,
    bigNumberStrings: false,
    waitForConnections: true,
  });
  // every new connection works in UTC
  (pool as any).pool.on('connection', (conn: any) => {
    conn.query("SET time_zone = '+00:00'");
  });
  return pool;
}

export async function closePool() {
  if (pool) {
    const p = pool;
    pool = null;
    await p.end();
  }
}

export type Db = Pool | PoolConnection;
export type Row = RowDataPacket & Record<string, any>;

export async function q<T = Row>(db: Db, sql: string, params: any[] = []): Promise<T[]> {
  const [rows] = await db.query<RowDataPacket[]>(sql, params);
  return rows as unknown as T[];
}

export async function one<T = Row>(db: Db, sql: string, params: any[] = []): Promise<T | null> {
  const rows = await q<T>(db, sql, params);
  return rows[0] ?? null;
}

export async function exec(db: Db, sql: string, params: any[] = []): Promise<ResultSetHeader> {
  const [r] = await db.query<ResultSetHeader>(sql, params);
  return r;
}

/** Run fn inside START TRANSACTION … COMMIT; any throw rolls back. */
export async function tx<T>(fn: (conn: PoolConnection) => Promise<T>, isolation?: 'READ COMMITTED'): Promise<T> {
  const conn = await getPool().getConnection();
  try {
    await conn.query("SET time_zone = '+00:00'");
    if (isolation) await conn.query(`SET TRANSACTION ISOLATION LEVEL ${isolation}`);
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (e) {
    await conn.rollback().catch(() => undefined);
    throw e;
  } finally {
    conn.release();
  }
}

export async function dbHealthy(): Promise<boolean> {
  try {
    await getPool().query('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

/** JSON columns come back as strings on MariaDB (LONGTEXT + json_valid) and as objects on MySQL 8. */
export function json<T = any>(v: unknown, fallback: T): T {
  if (v == null) return fallback;
  if (typeof v === 'string') {
    try {
      return JSON.parse(v) as T;
    } catch {
      // MySQL 8 hands JSON columns back already decoded: a JSON string value arrives as a plain string.
      return v as T;
    }
  }
  return v as T;
}
