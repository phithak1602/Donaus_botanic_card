// Team / school groups (03 §5, 04 §7.1): look up a join code, join (creates the member's run), host view.
import { Router } from 'express';
import { z } from 'zod';
import { groupAverage, type GroupByCode, type GroupView, type JoinGroupResponse, type Mode } from '@bcq/shared';
import { exec, getPool, one, q, tx, type Db } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah, AppError, conflict, notFound } from '../../lib/errors';
import { byPlayer, idParam, limiter, parse } from '../../lib/http';
import { now, startOfToday, today } from '../../lib/time';
import { settings } from '../../settings';
import { sessionUser } from '../users/service';
import { createRun, seasonFor, stationsDone, usableRun } from '../runs/service';

export const groupsRouter = Router();

interface GroupRow {
  id: number;
  order_id: number;
  kind: 'team' | 'school';
  group_name: string;
  owner_user_id: number;
  seats: number;
  join_code: string;
  play_mode: Mode;
  expires_at: Date;
}

type InvalidReason = 'not_found' | 'expired' | 'full';
const codeInvalid = (reason: InvalidReason) => new AppError('GROUP_CODE_INVALID', 404, 'Group code cannot be used', { reason });

const normCode = (raw: string) => raw.trim().toUpperCase();
const codeOk = (c: string) => /^[A-Z0-9]{6}$/.test(c);

async function seatsUsed(db: Db, groupId: number): Promise<number> {
  const r = await one<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM group_members WHERE group_id = ?', [groupId]);
  return Number(r?.n ?? 0);
}

const isExpired = (g: GroupRow, at: Date) => new Date(g.expires_at).getTime() <= at.getTime();

// ── GET /groups/by-code/:code ───────────────────────────────────────────────────────────────
groupsRouter.get(
  '/groups/by-code/:code',
  limiter({ windowMs: 60_000, limit: 30 }),
  ah(async (req, res) => {
    const db = getPool();
    const code = normCode(String(req.params.code ?? ''));
    if (!codeOk(code)) throw codeInvalid('not_found');
    const g = await one<GroupRow & { host_nickname: string }>(
      db,
      `SELECT g.*, u.nickname AS host_nickname FROM player_groups g JOIN users u ON u.id = g.owner_user_id WHERE g.join_code = ?`,
      [code],
    );
    if (!g) throw codeInvalid('not_found');
    if (isExpired(g, now())) throw codeInvalid('expired');
    const used = await seatsUsed(db, Number(g.id));
    if (used >= Number(g.seats)) throw codeInvalid('full');
    const out: GroupByCode = {
      id: Number(g.id),
      kind: g.kind,
      name: g.group_name,
      mode: g.play_mode,
      seats: Number(g.seats),
      seats_used: used,
      host_nickname: g.host_nickname,
      expires_at: new Date(g.expires_at).toISOString(),
    };
    res.json(out);
  }),
);

// ── POST /groups/:id/join ───────────────────────────────────────────────────────────────────
groupsRouter.post(
  '/groups/:id/join',
  requirePlayer,
  limiter({ windowMs: 60_000, limit: 20, key: byPlayer }),
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const { id } = parse(idParam, req.params);
    const body = parse(z.object({ code: z.string().max(20) }), req.body);
    const code = normCode(body.code);
    const s = await settings();

    const out = await tx<JoinGroupResponse>(async (conn) => {
      const at = now();
      // lock the group row: two joins cannot take the last seat together
      const g = await one<GroupRow>(conn, 'SELECT * FROM player_groups WHERE id = ? FOR UPDATE', [id]);
      if (!g || !codeOk(code) || g.join_code !== code) throw codeInvalid('not_found');

      const mine = await one<{ run_id: number | null }>(conn, 'SELECT run_id FROM group_members WHERE group_id = ? AND user_id = ?', [g.id, u.id]);
      if (mine) return { group_id: Number(g.id), run_id: Number(mine.run_id) };

      if (isExpired(g, at)) throw codeInvalid('expired');

      // 04 §7.1: one phone, one group per Bangkok day (players on the same phone may share that group)
      await q(conn, 'SELECT id FROM users WHERE phone = ? AND deleted_at IS NULL FOR UPDATE', [u.phone]);
      const dayStart = startOfToday(s, at);
      const other = await one<{ group_id: number }>(
        conn,
        `SELECT gm.group_id FROM group_members gm JOIN users x ON x.id = gm.user_id
          WHERE x.phone = ? AND x.deleted_at IS NULL AND gm.group_id <> ? AND gm.joined_at >= ? AND gm.joined_at < ?
          LIMIT 1`,
        [u.phone, g.id, dayStart, new Date(dayStart.getTime() + 86_400_000)],
      );
      if (other) throw conflict('GROUP_OTHER_TODAY', 'This phone is already in another group today');

      if (await usableRun(conn, Number(u.id), at)) throw conflict('RUN_ALREADY_ACTIVE', 'You already have a run for today');

      if ((await seatsUsed(conn, Number(g.id))) >= Number(g.seats)) throw conflict('GROUP_FULL', 'No seats left', { seats: Number(g.seats) });

      const seasonId = (await seasonFor(conn, at)) ?? (await one<{ season_id: number }>(conn, 'SELECT season_id FROM runs WHERE group_id = ? ORDER BY id LIMIT 1', [g.id]))?.season_id;
      if (seasonId == null) throw conflict('NO_SEASON', 'No season is open');
      const runId = await createRun(conn, {
        userId: Number(u.id),
        orderId: Number(g.order_id),
        groupId: Number(g.id),
        seasonId: Number(seasonId),
        mode: g.play_mode,
        playDate: today(s, at),
        validUntil: new Date(g.expires_at),
        startedAt: at,
      });
      await exec(conn, 'INSERT INTO group_members (group_id, user_id, run_id, is_host, plays, joined_at) VALUES (?, ?, ?, 0, 1, ?)', [
        g.id,
        u.id,
        runId,
        at,
      ]);
      return { group_id: Number(g.id), run_id: runId };
    });
    res.json(out);
  }),
);

// ── GET /groups/:id ─────────────────────────────────────────────────────────────────────────
groupsRouter.get(
  '/groups/:id',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const { id } = parse(idParam, req.params);
    const g = await one<GroupRow>(db, 'SELECT * FROM player_groups WHERE id = ?', [id]);
    if (!g) throw notFound('GROUP_NOT_FOUND');
    const rows = await q<{ user_id: number; nickname: string; is_host: number; plays: number; run_id: number | null; run_score: number | null }>(
      db,
      `SELECT gm.user_id, x.nickname, gm.is_host, gm.plays, gm.run_id, r.run_score
         FROM group_members gm
         JOIN users x ON x.id = gm.user_id
         LEFT JOIN runs r ON r.id = gm.run_id
        WHERE gm.group_id = ?
        ORDER BY gm.is_host DESC, gm.joined_at, gm.user_id`,
      [g.id],
    );
    const isOwner = Number(g.owner_user_id) === Number(u.id);
    if (!isOwner && !rows.some((m) => Number(m.user_id) === Number(u.id))) throw notFound('GROUP_NOT_FOUND');
    const done = await stationsDone(
      db,
      rows.filter((m) => m.run_id != null).map((m) => Number(m.run_id)),
    );
    const members = rows.map((m) => ({
      user_id: Number(m.user_id),
      nickname: m.nickname,
      is_host: !!m.is_host,
      plays: !!m.plays,
      stations_done: m.run_id != null ? (done.get(Number(m.run_id)) ?? 0) : 0,
      run_score: Number(m.run_score ?? 0),
    }));
    const out: GroupView = {
      id: Number(g.id),
      kind: g.kind,
      name: g.group_name,
      mode: g.play_mode,
      join_code: g.join_code,
      seats: Number(g.seats),
      seats_used: rows.length,
      expires_at: new Date(g.expires_at).toISOString(),
      average: groupAverage(members.map((m) => ({ score: m.run_score, plays: m.plays }))),
      members,
      is_host: isOwner,
    };
    res.json(out);
  }),
);
