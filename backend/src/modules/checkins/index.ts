// POST /checkins {qr}: station QR → check-in token, plant sign QR → sign scan. Rate limit 20/min/player (07).
import { Router } from 'express';
import { z } from 'zod';
import type { CheckinResponse, MockStationQrResponse } from '@bcq/shared';
import { config, mockScanAllowed } from '../../config';
import { getPool, q } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah, notFound } from '../../lib/errors';
import { stationQrText } from './qr';
import { byPlayer, limiter, parse } from '../../lib/http';
import { sessionUser } from '../users/service';
import { checkin } from './service';

export const checkinsRouter = Router();

const coord = z.number().finite();
const body = z.object({
  qr: z.string().trim().min(1).max(500),
  lat: coord.min(-90).max(90).nullable().optional(),
  lng: coord.min(-180).max(180).nullable().optional(),
  accuracy: coord.min(0).max(100_000).nullable().optional(),
});

checkinsRouter.post(
  '/checkins',
  requirePlayer,
  limiter({ windowMs: 60_000, limit: 20, key: byPlayer }),
  ah(async (req, res) => {
    const { qr, lat, lng, accuracy } = parse(body, req.body);
    const u = await sessionUser(getPool(), req.player?.sub);
    const out: CheckinResponse = await checkin(Number(u.id), qr, { lat: lat ?? null, lng: lng ?? null, accuracy: accuracy ?? null });
    res.json(out);
  }),
);

/**
 * Testing the real flow on a phone without the printed codes (owner, 2026-12-08): today's QR text of every open
 * station, for the map's "จำลอง: สแกนสถานี N" buttons. Development and tests only (owner, 2026-12-15: never on the
 * production server, TEST_MODE included); otherwise this path does not exist (404) and the buttons are not shown.
 * The text still goes through POST /checkins like a real scan.
 */
export const mockScanEnabled = () => mockScanAllowed(config());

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
