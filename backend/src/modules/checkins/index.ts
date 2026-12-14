// POST /checkins {qr}: station QR → check-in token, plant sign QR → sign scan. Rate limit 20/min/player (07).
import { Router } from 'express';
import { z } from 'zod';
import type { CheckinResponse, MockStationQrResponse } from '@bcq/shared';
import { config, testShortcuts } from '../../config';
import { getPool, q } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah, notFound } from '../../lib/errors';
import { stationQrText } from './qr';
import { byPlayer, limiter, parse } from '../../lib/http';
import { sessionUser } from '../users/service';
import { checkin } from './service';

export const checkinsRouter = Router();

const body = z.object({ qr: z.string().trim().min(1).max(500) });

checkinsRouter.post(
  '/checkins',
  requirePlayer,
  limiter({ windowMs: 60_000, limit: 20, key: byPlayer }),
  ah(async (req, res) => {
    const { qr } = parse(body, req.body);
    const u = await sessionUser(getPool(), req.player?.sub);
    const out: CheckinResponse = await checkin(Number(u.id), qr);
    res.json(out);
  }),
);

/**
 * Testing the real flow on a phone without the printed codes (owner, 2026-12-08): today's QR text of every open
 * station, for the Scanner's "จำลอง: สแกนสถานี N" buttons. Same rule as the on-screen OTP: only while
 * SMS_PROVIDER=mock and NODE_ENV is not production (or TEST_MODE=true, a trial on the server); otherwise this path does not exist (404). The text still goes
 * through POST /checkins like a real scan.
 */
export const mockScanEnabled = () => testShortcuts(config());

checkinsRouter.get(
  '/checkins/mock-qr',
  requirePlayer,
  ah(async (_req, res) => {
    if (!mockScanEnabled()) throw notFound();
    const rows = await q<{ id: number; qr_secret: string }>(getPool(), 'SELECT id, qr_secret FROM stations WHERE active = 1 ORDER BY id');
    const out: MockStationQrResponse = { stations: rows.map((r) => ({ id: Number(r.id), qr: stationQrText(r.qr_secret, Number(r.id)) })) };
    res.json(out);
  }),
);
