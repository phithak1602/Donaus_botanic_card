// GET /leaderboard (public; is_me / mine with a player cookie) · POST /reports/nickname (player). 07, 04 §6.
// For AdminReview (phase 6): pending reports = name_reports.status 'pending' (reported_user or reported_group);
// keep → users.nickname_status / player_groups.name_status 'ok', replace → random name + 'replaced'; confirming or
// voiding a flagged play changes the board too — call clearLeaderboardCache() after each review action.
import { Router } from 'express';
import { z } from 'zod';
import {
  BOARD_KINDS,
  BOARD_PERIODS,
  DEFAULT_BOARD_MODE,
  DUEL_BOARD_PERIODS,
  MODES,
  duelTierWins,
  type BoardKind,
  type BoardPeriod,
  type DuelBoardPeriod,
  type DuelBoardResponse,
  type DuelRankResponse,
  type LeaderboardResponse,
  type ReportNicknameResponse,
} from '@bcq/shared';
import { getPool } from '../../db';
import { optionalPlayer, requirePlayer } from '../../lib/auth';
import { ah } from '../../lib/errors';
import { byPlayer, limiter, parse } from '../../lib/http';
import { settings } from '../../settings';
import { getUser, sessionUser } from '../users/service';
import { getDuelBoard, getDuelRank } from './duel';
import { reportName } from './reports';
import { getLeaderboard } from './service';

export { clearLeaderboardCache } from './service';

export const leaderboardRouter = Router();

const boardQuery = z
  .object({
    kind: z.enum(BOARD_KINDS as [BoardKind, ...BoardKind[]]).optional(),
    /** alias of kind */
    type: z.enum(BOARD_KINDS as [BoardKind, ...BoardKind[]]).optional(),
    period: z.enum(BOARD_PERIODS as [BoardPeriod, ...BoardPeriod[]]).default('today'),
    mode: z.enum(MODES).default(DEFAULT_BOARD_MODE),
    season: z.coerce.number().int().positive().optional(),
  })
  .transform((v) => ({ kind: v.kind ?? v.type ?? 'solo', period: v.period, mode: v.mode, season: v.season }));

const duelBoardQuery = z.object({
  period: z.enum(DUEL_BOARD_PERIODS as [DuelBoardPeriod, ...DuelBoardPeriod[]]).default('season'),
});

const duelRankQuery = z.object({ match: z.coerce.number().int().positive().optional() });

const reportBody = z
  .object({
    user_id: z.number().int().positive().optional(),
    group_id: z.number().int().positive().optional(),
    reason: z.string().max(160).nullable().optional(),
  })
  .refine((b) => (b.user_id != null) !== (b.group_id != null), {
    message: 'exactly one of user_id / group_id',
    path: ['user_id'],
  });

leaderboardRouter.get(
  '/leaderboard',
  optionalPlayer,
  limiter({ windowMs: 60_000, limit: 60, key: byPlayer }),
  ah(async (req, res) => {
    const query = parse(boardQuery, req.query);
    const db = getPool();
    // a cookie of a deleted account is treated as no session
    const me = req.player ? await getUser(db, req.player.sub) : null;
    const out: LeaderboardResponse = await getLeaderboard(db, await settings(), {
      ...query,
      me: me ? Number(me.id) : null,
    });
    res.set('Cache-Control', 'private, no-store');
    res.json(out);
  }),
);

leaderboardRouter.get(
  '/leaderboard/duel',
  optionalPlayer,
  limiter({ windowMs: 60_000, limit: 60, key: byPlayer }),
  ah(async (req, res) => {
    const { period } = parse(duelBoardQuery, req.query);
    const db = getPool();
    const me = req.player ? await getUser(db, req.player.sub) : null;
    const out: DuelBoardResponse = await getDuelBoard(
      db,
      period,
      me ? Number(me.id) : null,
      duelTierWins((await settings()).duel_tiers),
    );
    res.set('Cache-Control', 'private, no-store');
    res.json(out);
  }),
);

leaderboardRouter.get(
  '/me/duel-rank',
  requirePlayer,
  limiter({ windowMs: 60_000, limit: 60, key: byPlayer }),
  ah(async (req, res) => {
    const { match } = parse(duelRankQuery, req.query);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const out: DuelRankResponse = await getDuelRank(
      db,
      Number(u.id),
      match ?? null,
      duelTierWins((await settings()).duel_tiers),
    );
    res.set('Cache-Control', 'private, no-store');
    res.json(out);
  }),
);

leaderboardRouter.post(
  '/reports/nickname',
  requirePlayer,
  limiter({ windowMs: 10 * 60_000, limit: 10, key: byPlayer }),
  ah(async (req, res) => {
    const body = parse(reportBody, req.body);
    const u = await sessionUser(getPool(), req.player?.sub);
    const out: ReportNicknameResponse = await reportName(Number(u.id), body, await settings());
    res.json(out);
  }),
);
