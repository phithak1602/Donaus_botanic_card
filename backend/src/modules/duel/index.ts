// GET|PUT /me/deck (DeckBuilder, DuelLobby) · GET /me/duels (DuelHistory) · GET /me/duels/:id (DuelResult/DuelLose
// after a reload). The live match runs on Socket.IO /duel (./realtime). Contract: shared/src/api-duel.ts.
import { Router } from 'express';
import { z } from 'zod';
import type { DeckResponse, DuelHistoryResponse, DuelMatchDetail } from '@bcq/shared';
import { getPool } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah, notFound } from '../../lib/errors';
import { byPlayer, idParam, limiter, parse } from '../../lib/http';
import { settings } from '../../settings';
import { sessionUser } from '../users/service';
import { duelConfig } from './config';
import { deckResponse, loadDeck, saveDeck } from './deck';
import { activityOf } from './hub';
import { duelDetail, duelHistory } from './service';
import './realtime';

export const duelRouter = Router();

const deckBody = z.object({ card_ids: z.array(z.number().int().positive().nullable()).max(20) });
const historyQuery = z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) });

duelRouter.get(
  '/me/deck',
  requirePlayer,
  ah(async (req, res) => {
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const c = duelConfig(await settings());
    const out: DeckResponse = deckResponse(await loadDeck(db, Number(u.id), c), c);
    res.json(out);
  }),
);

duelRouter.put(
  '/me/deck',
  requirePlayer,
  limiter({ windowMs: 60_000, limit: 30, key: byPlayer }),
  ah(async (req, res) => {
    const { card_ids } = parse(deckBody, req.body);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const c = duelConfig(await settings());
    await saveDeck(db, Number(u.id), card_ids, c);
    const out: DeckResponse = deckResponse(await loadDeck(db, Number(u.id), c), c);
    res.json(out);
  }),
);

duelRouter.get(
  '/me/duels',
  requirePlayer,
  ah(async (req, res) => {
    const { limit } = parse(historyQuery, req.query);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const s = await settings();
    const out: DuelHistoryResponse = await duelHistory(db, Number(u.id), limit, s, duelConfig(s), activityOf(Number(u.id)));
    res.json(out);
  }),
);

duelRouter.get(
  '/me/duels/:id',
  requirePlayer,
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const s = await settings();
    const out: DuelMatchDetail | null = await duelDetail(db, Number(u.id), id, s, duelConfig(s));
    if (!out) throw notFound('DUEL_NOT_FOUND');
    res.json(out);
  }),
);
