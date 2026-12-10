// POST /plays — a finished station game (online, or later from the offline queue). Rate limit 10/min/player (07).
import { Router } from 'express';
import { z } from 'zod';
import { GAME_IDS, type PlayRequest } from '@bcq/shared';
import { getPool } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah } from '../../lib/errors';
import { byPlayer, limiter, parse, playerLang } from '../../lib/http';
import { sessionUser } from '../users/service';
import { submitPlay } from './service';

export const playsRouter = Router();

const finite = z.number().finite();
// generous bounds: they only keep junk out of the DB columns (raw_score DECIMAL(12,2), duration_ms INT UNSIGNED)
const BIG = 1_000_000_000;
const DAY_MS = 24 * 3600 * 1000;
const eventLog = z.record(z.string().max(40), finite.min(-BIG).max(BIG)).refine((o) => Object.keys(o).length <= 40, 'too many keys');

const playBody = z.object({
  checkin_token: z.string().min(1).max(100),
  game_type: z.enum(GAME_IDS),
  is_fallback: z.boolean(),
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
});

playsRouter.post(
  '/plays',
  requirePlayer,
  limiter({ windowMs: 60_000, limit: 10, key: byPlayer }),
  ah(async (req, res) => {
    const body = parse(playBody, req.body) as PlayRequest;
    const u = await sessionUser(getPool(), req.player?.sub);
    res.json(await submitPlay(Number(u.id), body, playerLang(req, u.locale)));
  }),
);
