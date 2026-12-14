// GET /signs/:plantId — SignScan page after a plant sign QR (the scan itself is POST /checkins).
import { Router } from 'express';
import { z } from 'zod';
import { getPool } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah } from '../../lib/errors';
import { parse, playerLang } from '../../lib/http';
import { now } from '../../lib/time';
import { sessionUser } from '../users/service';
import { signView } from './service';

export const signsRouter = Router();

const params = z.object({ plantId: z.coerce.number().int().positive().max(100000) });

signsRouter.get(
  '/signs/:plantId',
  requirePlayer,
  ah(async (req, res) => {
    const { plantId } = parse(params, req.params);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    res.json(await signView(db, Number(u.id), plantId, playerLang(req, u.locale), now()));
  }),
);
