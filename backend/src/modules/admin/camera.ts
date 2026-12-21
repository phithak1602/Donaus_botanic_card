import type { Settings } from '@bcq/shared';
import { q, type Db } from '../../db';
import { today } from '../../lib/time';
import { adminCfg } from '../admin-finance/service';

export async function cameraIssues(db: Db, s: Settings, at: Date): Promise<Map<number, number>> {
  const cfg = adminCfg(s);
  const rows = await q<{ station_id: number; n: number; fb: number }>(
    db,
    `SELECT station_id, COUNT(*) AS n, SUM(is_fallback) AS fb FROM plays
      WHERE station_id IS NOT NULL AND play_date = ? GROUP BY station_id`,
    [today(s, at)],
  );
  const out = new Map<number, number>();
  for (const r of rows) {
    const plays = Number(r.n);
    const pct = Math.round((Number(r.fb) / plays) * 100);
    if (plays >= cfg.camera_issue_min_plays && pct >= cfg.camera_issue_pct) out.set(Number(r.station_id), pct);
  }
  return out;
}
