import { Router } from 'express';
import { z } from 'zod';
import { DEFAULT_BOARD_MODE, MODES, type AdminRanking } from '@bcq/shared';
import { getPool, q } from '../../db';
import { ah } from '../../lib/errors';
import { parse } from '../../lib/http';
import { maskPhone } from '../../lib/phone';
import { now } from '../../lib/time';
import { staffSession } from '../admin/staff';
import { stationsDone, stationsTotal } from '../runs/service';
import { settings } from '../../settings';
import { resolveSeason } from './season';
import { soloBoard } from './service';

export const adminRankingRouter = Router();

const PER_PAGE = 20;
const SEASONS_MAX = 50;

const rankingQuery = z.object({
  mode: z.enum(MODES).default(DEFAULT_BOARD_MODE),
  season: z.union([z.literal('all'), z.coerce.number().int().positive()]).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

adminRankingRouter.get(
  '/admin/ranking',
  ...staffSession(),
  ah(async (req, res) => {
    const { mode, season: wanted, page } = parse(rankingQuery, req.query);
    const db = getPool();
    const everySeason = wanted === 'all';
    const season = everySeason ? null : await resolveSeason(db, wanted);
    const [board, seasons] = await Promise.all([
      everySeason || season ? soloBoard(db, await settings(), mode, season?.id ?? null) : null,
      q<{ id: number; name_th: string }>(
        db,
        'SELECT id, name_th FROM seasons ORDER BY starts_at DESC, id DESC LIMIT ?',
        [SEASONS_MAX],
      ),
    ]);
    const shown = (board?.ranked ?? []).slice((page - 1) * PER_PAGE, page * PER_PAGE);
    const ids = shown.map((e) => e.userId);
    const phones = ids.length
      ? await q<{ id: number; phone: string | null }>(
          db,
          `SELECT id, phone FROM users WHERE id IN (${ids.map(() => '?').join(',')})`,
          ids,
        )
      : [];
    const phoneOf = new Map(phones.map((u) => [Number(u.id), u.phone ?? '']));
    const runIds = shown.map((e) => e.runId).filter((id): id is number => id !== null);
    const [done, total] = await Promise.all([stationsDone(db, runIds), stationsTotal(db)]);
    const held = new Set((board?.all ?? []).filter((e) => e.score > 0 && (e.hidden || e.flagged)).map((e) => e.userId));
    const out: AdminRanking = {
      mode,
      season: season?.id ?? null,
      seasons: seasons.map((s) => ({ id: Number(s.id), name_th: s.name_th })),
      rows: shown.map((e) => ({
        rank: e.rank,
        user_id: Number(e.userId),
        nickname: e.name,
        phone_masked: maskPhone(phoneOf.get(Number(e.userId)) ?? ''),
        score: e.score,
        play_date: e.date,
        completed: e.completedAt !== null,
        stations_played: e.runId === null ? 0 : (done.get(e.runId) ?? 0),
      })),
      total: board?.ranked.length ?? 0,
      held: held.size,
      page,
      per_page: PER_PAGE,
      stations_total: total,
      generated_at: (board?.builtAt ?? now()).toISOString(),
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);
