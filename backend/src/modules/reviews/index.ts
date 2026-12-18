import { Router } from 'express';
import { z } from 'zod';
import type { RunReviewResult, RunReviewState } from '@bcq/shared';
import { exec, getPool, tx } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah, bad, conflict } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { addGp, balance } from '../../lib/ledger';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { expireRuns } from '../runs/service';
import { sessionUser } from '../users/service';
import { cleanComment, playedStations, reviewPaid, reviewRun, reviewState, runEnded } from './service';
import { adminFeedbackRouter } from './admin';

export const reviewsRouter = Router();

const reviewBody = z
  .object({
    stars: z.number().int().min(1).max(5),
    fav_station_id: z.number().int().positive().nullable(),
    comment: z.string().max(500).nullable(),
  })
  .strict();

const reviewGp = async () => {
  const v = (await settings()).gp_sources.review;
  return Number.isInteger(v) && v >= 0 ? v : 20;
};

reviewsRouter.get(
  '/me/runs/:id/review',
  requirePlayer,
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    await expireRuns(db, now(), Number(u.id));
    const run = await reviewRun(db, Number(u.id), id);
    const out: RunReviewState = await reviewState(db, run, await reviewGp());
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

reviewsRouter.post(
  '/me/runs/:id/review',
  requirePlayer,
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const body = parse(reviewBody, req.body);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const userId = Number(u.id);
    await expireRuns(db, now(), userId);
    const gp = await reviewGp();
    await tx(async (conn) => {
      const run = await reviewRun(conn, userId, id);
      if (!runEnded(run)) throw conflict('RUN_NOT_ENDED');
      if (await reviewPaid(conn, run)) throw conflict('ALREADY_REVIEWED');
      const played = await playedStations(conn, run.id);
      if (!played.length) throw conflict('RUN_NOT_PLAYED');
      if (body.fav_station_id != null && !played.some((s) => s.id === body.fav_station_id))
        throw bad('FAV_STATION_NOT_PLAYED');
      try {
        await exec(
          conn,
          'INSERT INTO run_reviews (run_id, user_id, stars, fav_station_id, comment, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [run.id, userId, body.stars, body.fav_station_id, cleanComment(body.comment), now()],
        );
      } catch (e) {
        if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw conflict('ALREADY_REVIEWED');
        throw e;
      }
      await addGp(conn, {
        userId,
        delta: gp,
        reason: 'review',
        refType: 'run',
        refId: run.id,
        seasonId: run.season_id,
      });
    });
    const out: RunReviewResult = { gp_added: gp, balance: await balance(db, userId) };
    res.json(out);
  }),
);

reviewsRouter.use(adminFeedbackRouter);
