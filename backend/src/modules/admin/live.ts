import { q, type Db } from '../../db';

const LOOK_BACK_MS = 24 * 3600_000;

export async function liveByStation(db: Db, at: Date): Promise<Map<number, number>> {
  const rows = await q<{ station_id: number; n: number }>(
    db,
    `SELECT c.station_id, COUNT(*) AS n
       FROM (SELECT user_id, MAX(id) AS id FROM checkins WHERE created_at >= ? AND created_at <= ? GROUP BY user_id) m
       JOIN checkins c ON c.id = m.id
       JOIN runs r ON r.id = c.run_id
      WHERE c.expires_at > ? AND r.status IN ('active', 'completed') AND r.valid_until > ?
      GROUP BY c.station_id
      ORDER BY c.station_id`,
    [new Date(at.getTime() - LOOK_BACK_MS), at, at, at],
  );
  return new Map(rows.map((r) => [Number(r.station_id), Number(r.n)]));
}
