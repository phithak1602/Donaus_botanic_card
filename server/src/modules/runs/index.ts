// GET /me/run/current (run + progress of the 10 stations), GET /me/runs/:id/summary (RunComplete)
// + the "expire runs at park close" job.
import { Router } from 'express';
import type { CurrentRunResponse, RunSummary } from '@bcq/shared';
import { getPool } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { balance } from '../../lib/ledger';
import { log } from '../../lib/log';
import { now } from '../../lib/time';
import { registerJob } from '../../jobs';
import { settings } from '../../settings';
import { sessionUser } from '../users/service';
import { runProgress } from '../stations/service';
import { expireRuns, toRunView, usableRun } from './service';
import { runSummary } from './summary';

export const runsRouter = Router();

runsRouter.get(
  '/me/run/current',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const at = now();
    // lazy expiry: the job runs every few minutes, this keeps the answer exact in between
    await expireRuns(db, at, Number(u.id));
    const run = await usableRun(db, Number(u.id), at);
    const view = run ? { ...(await toRunView(db, run)), stations: await runProgress(db, run, await settings(), at) } : null;
    const body: CurrentRunResponse = { run: view, gp_balance: await balance(db, Number(u.id)) };
    res.json(body);
  }),
);

runsRouter.get(
  '/me/runs/:id/summary',
  requirePlayer,
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    // the run's status (expired) is kept exact as in /me/run/current
    await expireRuns(db, now(), Number(u.id));
    const out: RunSummary = await runSummary(db, Number(u.id), id, await settings());
    res.json(out);
  }),
);

/** Cron: runs past valid_until (park close) → expired. Group codes need no update: expires_at is checked on use. */
export async function expireRunsJob() {
  const n = await expireRuns(getPool(), now());
  if (n) log.info({ expired: n }, 'runs expired');
  return n;
}

// Every 5 minutes rather than exactly at close, so a park_hours change in settings needs no restart.
registerJob({ name: 'expire-runs', cron: '*/5 * * * *', run: expireRunsJob });
