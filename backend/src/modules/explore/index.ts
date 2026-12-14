// GET /explore/spots (geofencing on the map) · POST /explore/:spotId/plays (ExplorerAR result, 07).
// Rate limits: 6 explorer results/min per player and 4/min per player per spot (no check-in token here).
import { Router, type Request } from 'express';
import { z } from 'zod';
import { GAME_IDS, type ExplorePlayRequest, type ExplorePlayResponse, type ExploreSpot } from '@bcq/shared';
import { getPool } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah } from '../../lib/errors';
import { byPlayer, limiter, parse, playerLang } from '../../lib/http';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { sessionUser } from '../users/service';
import { listSpots, submitExplorePlay } from './service';

export const exploreRouter = Router();

const finite = z.number().finite();
// generous bounds: they only keep junk out of the DB columns (same as POST /plays)
const BIG = 1_000_000_000;
const DAY_MS = 24 * 3600 * 1000;
const eventLog = z.record(z.string().max(40), finite.min(-BIG).max(BIG)).refine((o) => Object.keys(o).length <= 40, 'too many keys');

const spotParam = z.object({ spotId: z.coerce.number().int().positive() });

const exploreBody = z.object({
  game_type: z.enum(GAME_IDS),
  raw: z.object({
    rawScore: finite.min(-BIG).max(BIG),
    durationMs: finite.min(0).max(DAY_MS),
    events: eventLog.optional(),
    finishedLevels: z.number().int().min(0).max(1000).optional(),
    livesLeft: finite.min(0).max(1000).optional(),
    extra: z
      .record(z.string().max(40), z.union([finite, z.array(finite).max(100)]))
      .refine((o) => Object.keys(o).length <= 40, 'too many keys')
      .optional(),
  }),
  duration_ms: z.number().int().min(0).max(DAY_MS),
  events_digest: eventLog.nullable(),
  client_started_at: z.string().max(40).refine((v) => Number.isFinite(Date.parse(v)), 'not a date'),
  client_play_id: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  lat: finite.min(-90).max(90).nullable().default(null),
  lng: finite.min(-180).max(180).nullable().default(null),
  accuracy: finite.min(0).max(100_000).nullable().default(null),
});

const bySpot = (req: Request) => `${byPlayer(req)}:s${String(req.params.spotId ?? '')}`;

exploreRouter.get(
  '/explore/spots',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const out: ExploreSpot[] = await listSpots(db, Number(u.id), now(), await settings());
    res.json(out);
  }),
);

exploreRouter.post(
  '/explore/:spotId/plays',
  requirePlayer,
  limiter({ windowMs: 60_000, limit: 6, key: byPlayer }),
  limiter({ windowMs: 60_000, limit: 4, key: bySpot }),
  ah(async (req, res) => {
    const { spotId } = parse(spotParam, req.params);
    const body = parse(exploreBody, req.body) as ExplorePlayRequest;
    const u = await sessionUser(getPool(), req.player?.sub);
    const out: ExplorePlayResponse = await submitExplorePlay(Number(u.id), spotId, body, playerLang(req, u.locale));
    res.json(out);
  }),
);
