// POST /reports/nickname — a player reports an improper nickname or team/school name (04 §6, 08 AdminReview).
// The name leaves every board at once (users.nickname_status / player_groups.name_status = 'reported') and a
// name_reports row (status 'pending') waits for staff. One report per reporter per target per Bangkok day.
import type { ReportNicknameResponse, Settings } from '@bcq/shared';
import { exec, one, tx } from '../../db';
import { bad, notFound } from '../../lib/errors';
import { now, startOfToday } from '../../lib/time';
import { clearLeaderboardCache } from './service';

export async function reportName(
  reporterId: number,
  target: { user_id?: number; group_id?: number; reason?: string | null },
  s: Settings,
): Promise<ReportNicknameResponse> {
  const at = now();
  const dayStart = startOfToday(s, at);
  const out = await tx(async (conn) => {
    // one reporter at a time (keeps "once per target per day" true under double taps)
    await one(conn, 'SELECT id FROM users WHERE id = ? FOR UPDATE', [reporterId]);
    let col: 'reported_user' | 'reported_group';
    let id: number;
    if (target.user_id != null) {
      col = 'reported_user';
      id = target.user_id;
      if (id === reporterId) throw bad('REPORT_SELF', 'You cannot report your own name');
      const u = await one<{ id: number }>(conn, 'SELECT id FROM users WHERE id = ? AND deleted_at IS NULL', [id]);
      if (!u) throw notFound('REPORT_TARGET_NOT_FOUND');
    } else {
      col = 'reported_group';
      id = target.group_id!;
      const g = await one<{ id: number; mine: number }>(
        conn,
        'SELECT g.id, EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = g.id AND gm.user_id = ?) AS mine FROM player_groups g WHERE g.id = ?',
        [reporterId, id],
      );
      if (!g) throw notFound('REPORT_TARGET_NOT_FOUND');
      if (Number(g.mine)) throw bad('REPORT_SELF', 'You cannot report your own group');
    }
    const dup = await one(conn, `SELECT id FROM name_reports WHERE reported_by = ? AND ${col} = ? AND created_at >= ? LIMIT 1`, [reporterId, id, dayStart]);
    if (dup) return { ok: true as const, already: true };
    await exec(conn, `INSERT INTO name_reports (${col}, reported_by, reason, status, created_at) VALUES (?, ?, ?, 'pending', ?)`, [
      id,
      reporterId,
      target.reason?.trim() || null,
      at,
    ]);
    if (col === 'reported_user') await exec(conn, "UPDATE users SET nickname_status = 'reported' WHERE id = ?", [id]);
    else await exec(conn, "UPDATE player_groups SET name_status = 'reported' WHERE id = ?", [id]);
    return { ok: true as const, already: false };
  });
  if (!out.already) clearLeaderboardCache();
  return out;
}
