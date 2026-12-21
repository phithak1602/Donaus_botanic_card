// AdminFinance players: search by phone / nickname (masked phone only, 09 PDPA), detail, manual GP change
// (04 §5 "ปรับโดยพนักงาน ± ต้องมีเหตุผล": one gp_ledger row staff_adjust with the staff id + audit, one transaction),
// and the pending name reports (the decision itself is made in AdminReview). Orders of a player are for the tester only.
import { Router } from 'express';
import { z } from 'zod';
import type {
  AdminLedgerLine,
  AdminPlayerDetail,
  AdminPlayerListRow,
  AdminPlayerRow,
  AdminPlayersPage,
  AdminPlayersSummary,
  AdminReportedName,
} from '@bcq/shared';
import { getPool, one, q, tx, type Db } from '../../db';
import { audit } from '../../lib/audit';
import { ah, bad, conflict, notFound } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { addGp, balance, lockUser } from '../../lib/ledger';
import { maskPhone, normalisePhone } from '../../lib/phone';
import { addMinutes, now, startOfToday, today } from '../../lib/time';
import { settings } from '../../settings';
import { isTester, staffSession } from '../admin/staff';
import { DELETED_NICKNAME } from '../users/service';
import { ORDER_SELECT, adminCfg, iso, phoneTail, toOrderRow, type OrderDbRow } from './service';

export const playersRouter = Router();

const PLAYER_SELECT = `
  SELECT u.id, u.nickname, u.nickname_status, u.phone, u.age_group, u.created_at, u.deleted_at,
         (SELECT COUNT(*) FROM runs r WHERE r.user_id = u.id AND r.status <> 'refunded') AS runs,
         (SELECT COALESCE(SUM(l.delta), 0) FROM gp_ledger l WHERE l.user_id = u.id) AS gp
    FROM users u`;

interface PlayerDbRow {
  id: number;
  nickname: string;
  nickname_status: AdminPlayerRow['nickname_status'];
  phone: string;
  age_group: AdminPlayerRow['age_group'];
  created_at: Date;
  deleted_at: Date | null;
  runs: number;
  gp: number;
}

const toPlayer = (r: PlayerDbRow): AdminPlayerRow => ({
  id: Number(r.id),
  nickname: r.deleted_at ? DELETED_NICKNAME : r.nickname,
  nickname_status: r.nickname_status,
  phone_masked: maskPhone(r.phone ?? ''),
  age_group: r.age_group,
  created_at: iso(r.created_at)!,
  runs: Number(r.runs),
  gp: Number(r.gp),
});

const PER_PAGE = 20;
const listQuery = z.object({
  scope: z.enum(['today', 'all']).default('all'),
  q: z.string().trim().max(60).default(''),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

function searchWhere(text: string): { sql: string; params: string[] } {
  if (!text) return { sql: 'u.deleted_at IS NULL', params: [] };
  const phone = normalisePhone(text);
  if (phone) return { sql: 'u.deleted_at IS NULL AND u.phone = ?', params: [phone] };
  const name = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const tail = phoneTail(text);
  return tail
    ? { sql: 'u.deleted_at IS NULL AND (u.nickname LIKE ? OR u.phone LIKE ?)', params: [name, `%${tail}`] }
    : { sql: 'u.deleted_at IS NULL AND u.nickname LIKE ?', params: [name] };
}

type ListDbRow = Omit<PlayerDbRow, 'runs' | 'gp'> & { last_play_at: Date | null };

async function withCounts(db: Db, rows: ListDbRow[]): Promise<AdminPlayerListRow[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const count = async (sql: string, list: (number | string)[]) => {
    const found = await q<{ k: number | string; n: number }>(db, sql, [list]);
    return new Map(found.map((r) => [String(r.k), Number(r.n)]));
  };
  const [gp, runs, phones] = await Promise.all([
    count('SELECT user_id AS k, SUM(delta) AS n FROM gp_ledger WHERE user_id IN (?) GROUP BY user_id', ids),
    count(
      "SELECT user_id AS k, COUNT(*) AS n FROM runs WHERE user_id IN (?) AND status <> 'refunded' GROUP BY user_id",
      ids,
    ),
    count(
      'SELECT phone AS k, COUNT(*) AS n FROM users WHERE phone IN (?) AND deleted_at IS NULL GROUP BY phone',
      rows.map((r) => r.phone),
    ),
  ]);
  return rows.map((r) => ({
    ...toPlayer({ ...r, gp: gp.get(String(r.id)) ?? 0, runs: runs.get(String(r.id)) ?? 0 }),
    last_play_at: iso(r.last_play_at),
    phone_players: phones.get(r.phone) ?? 1,
  }));
}

playersRouter.get(
  '/admin/players',
  ...staffSession(),
  ah(async (req, res) => {
    const { scope, q: text, page } = parse(listQuery, req.query);
    const db = getPool();
    const s = await settings();
    const where = searchWhere(text);
    const isToday = scope === 'today';
    const from = `FROM users u ${isToday ? 'JOIN' : 'LEFT JOIN'} (
        SELECT user_id, MAX(id) AS run_id FROM runs
         WHERE status <> 'refunded'${isToday ? ' AND play_date = ?' : ''} GROUP BY user_id
      ) l ON l.user_id = u.id`;
    const day = isToday ? [today(s)] : [];
    const [total, rows] = await Promise.all([
      one<{ n: number }>(db, `SELECT COUNT(*) AS n ${isToday ? from : 'FROM users u'} WHERE ${where.sql}`, [
        ...day,
        ...where.params,
      ]),
      q<ListDbRow>(
        db,
        `SELECT p.*, r.started_at AS last_play_at
           FROM (SELECT u.id, u.nickname, u.nickname_status, u.phone, u.age_group, u.created_at, u.deleted_at, l.run_id
                   ${from} WHERE ${where.sql} ORDER BY l.run_id DESC, u.id DESC LIMIT ? OFFSET ?) p
           LEFT JOIN runs r ON r.id = p.run_id
          ORDER BY p.run_id DESC, p.id DESC`,
        [...day, ...where.params, PER_PAGE, (page - 1) * PER_PAGE],
      ),
    ]);
    const out: AdminPlayersPage = {
      scope,
      q: text,
      page,
      per_page: PER_PAGE,
      total: Number(total?.n ?? 0),
      gp_adjust_max: adminCfg(s).gp_adjust_max,
      rows: await withCounts(db, rows),
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

playersRouter.get(
  '/admin/players/summary',
  ...staffSession(),
  ah(async (_req, res) => {
    const db = getPool();
    const from = startOfToday(await settings());
    const [users, all, gone, codes] = await Promise.all([
      one<{ total: number; new_today: number; new_yesterday: number; under15: number }>(
        db,
        `SELECT COUNT(*) AS total, COALESCE(SUM(created_at >= ?), 0) AS new_today,
                COALESCE(SUM(created_at >= ? AND created_at < ?), 0) AS new_yesterday,
                COALESCE(SUM(age_group = 'under15'), 0) AS under15
           FROM users WHERE deleted_at IS NULL`,
        [from, addMinutes(from, -24 * 60), from],
      ),
      one<{ gp: number }>(db, 'SELECT COALESCE(SUM(delta), 0) AS gp FROM gp_ledger'),
      one<{ gp: number }>(
        db,
        `SELECT COALESCE(SUM(l.delta), 0) AS gp FROM users u JOIN gp_ledger l ON l.user_id = u.id
          WHERE u.deleted_at IS NOT NULL`,
      ),
      one<{ n: number }>(
        db,
        'SELECT COUNT(*) AS n FROM phone_pins WHERE temp_code_hash IS NOT NULL AND temp_expires_at > ?',
        [now()],
      ),
    ]);
    const out: AdminPlayersSummary = {
      total: Number(users?.total ?? 0),
      new_today: Number(users?.new_today ?? 0),
      new_yesterday: Number(users?.new_yesterday ?? 0),
      under15: Number(users?.under15 ?? 0),
      gp_unused: Number(all?.gp ?? 0) - Number(gone?.gp ?? 0),
      temp_codes: Number(codes?.n ?? 0),
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

async function playerDetail(db: Db, id: number, withOrders: boolean): Promise<AdminPlayerDetail> {
  const r = await one<PlayerDbRow>(db, `${PLAYER_SELECT} WHERE u.id = ?`, [id]);
  if (!r) throw notFound('PLAYER_NOT_FOUND');
  const s = await settings();
  const ledger = await q<{
    id: number;
    delta: number;
    reason: string;
    note: string | null;
    staff: string | null;
    created_at: Date;
  }>(
    db,
    `SELECT l.id, l.delta, l.reason, l.note, st.display_name AS staff, l.created_at
       FROM gp_ledger l LEFT JOIN staff_users st ON st.id = l.staff_id
      WHERE l.user_id = ? ORDER BY l.id DESC LIMIT 20`,
    [id],
  );
  const orders = withOrders
    ? await q<OrderDbRow>(db, `${ORDER_SELECT} WHERE o.buyer_user_id = ? ORDER BY o.id DESC LIMIT 20`, [id])
    : [];
  return {
    ...toPlayer(r),
    deleted: !!r.deleted_at,
    ledger: ledger.map((l): AdminLedgerLine => ({
      id: Number(l.id),
      delta: Number(l.delta),
      reason: l.reason,
      note: l.note,
      staff_name: l.staff,
      created_at: iso(l.created_at)!,
    })),
    orders: orders.map((o) => toOrderRow(o, s)),
  };
}

playersRouter.get(
  '/admin/players/:id',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.set('Cache-Control', 'no-store');
    res.json(await playerDetail(getPool(), id, isTester(req)));
  }),
);

const adjustBody = z
  .object({
    delta: z
      .number()
      .int()
      .refine((n) => n !== 0, { message: 'delta must not be 0' }),
    reason: z.string().trim().min(3).max(255),
  })
  .strict();

playersRouter.post(
  '/admin/players/:id/gp-adjust',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const body = parse(adjustBody, req.body);
    const s = await settings();
    const max = adminCfg(s).gp_adjust_max;
    if (Math.abs(body.delta) > max) throw bad('GP_ADJUST_TOO_LARGE', `at most ±${max} GP at once`, { max });
    const staffId = req.staff!.sub;
    const ledgerId = await tx(async (conn) => {
      const u = await one<{ id: number; deleted_at: Date | null }>(
        conn,
        'SELECT id, deleted_at FROM users WHERE id = ?',
        [id],
      );
      if (!u || u.deleted_at) throw notFound('PLAYER_NOT_FOUND');
      await lockUser(conn, id);
      const before = await balance(conn, id);
      if (before + body.delta < 0) throw conflict('GP_NOT_ENOUGH', 'The balance would go below 0', { balance: before });
      // the GP belongs to the live season (expiry 04 §5); null when no season is live
      const season = await one<{ id: number }>(
        conn,
        "SELECT id FROM seasons WHERE status = 'live' ORDER BY starts_at DESC LIMIT 1",
      );
      const lid = await addGp(conn, {
        userId: id,
        delta: body.delta,
        reason: 'staff_adjust',
        refType: 'staff',
        refId: staffId,
        seasonId: season ? Number(season.id) : null,
        staffId,
        note: body.reason,
      });
      await audit(conn, {
        actorType: 'staff',
        actorId: staffId,
        action: 'gp_adjust',
        target: `user:${id}`,
        payload: {
          delta: body.delta,
          reason: body.reason,
          balance_before: before,
          balance_after: before + body.delta,
          ledger_id: lid,
        },
      });
      return lid;
    });
    const p = await one<PlayerDbRow>(getPool(), `${PLAYER_SELECT} WHERE u.id = ?`, [id]);
    res.json({ player: toPlayer(p!), ledger_id: ledgerId });
  }),
);

playersRouter.get(
  '/admin/names/reported',
  ...staffSession(),
  ah(async (_req, res) => {
    const rows = await q<{
      kind: 'user' | 'group';
      id: number;
      name: string;
      reports: number;
      reason: string | null;
      first_at: Date;
    }>(
      getPool(),
      `SELECT 'user' AS kind, u.id, u.nickname AS name, COUNT(nr.id) AS reports,
              SUBSTRING_INDEX(GROUP_CONCAT(nr.reason ORDER BY nr.id SEPARATOR '\\n'), '\\n', 1) AS reason, MIN(nr.created_at) AS first_at
         FROM users u JOIN name_reports nr ON nr.reported_user = u.id AND nr.status = 'pending'
        WHERE u.nickname_status = 'reported' AND u.deleted_at IS NULL
        GROUP BY u.id
       UNION ALL
       SELECT 'group' AS kind, g.id, g.group_name AS name, COUNT(nr.id) AS reports,
              SUBSTRING_INDEX(GROUP_CONCAT(nr.reason ORDER BY nr.id SEPARATOR '\\n'), '\\n', 1) AS reason, MIN(nr.created_at) AS first_at
         FROM player_groups g JOIN name_reports nr ON nr.reported_group = g.id AND nr.status = 'pending'
        WHERE g.name_status = 'reported'
        GROUP BY g.id
       ORDER BY first_at
       LIMIT 100`,
    );
    const out: AdminReportedName[] = rows.map((r) => ({
      kind: r.kind,
      id: Number(r.id),
      name: r.name,
      reports: Number(r.reports),
      reason: r.reason ?? null,
      first_at: iso(r.first_at)!,
    }));
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);
