// POST /redemptions (5/min/user) · GET /redemptions/:token · POST /redemptions/:token/cancel — player side of 03 §7.
import { Router } from 'express';
import { z } from 'zod';
import type { CreateRedemptionResponse, RedemptionStatus, WallpaperRedemptionResponse } from '@bcq/shared';
import { gpToBaht } from '@bcq/shared';
import { getPool, tx } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah, notFound } from '../../lib/errors';
import { byPlayer, idParam, limiter, parse } from '../../lib/http';
import { log } from '../../lib/log';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { sessionUser } from '../users/service';
import { notifyRedemption } from './realtime';
import {
  byToken,
  cancelRedemption,
  createRedemption,
  ownedWallpaperFile,
  rateOf,
  redeemWallpaper,
  shortCodeOf,
  statusView,
} from './service';
import { wallpaperDir, wallpaperType } from './wallpaperFiles';

export const redemptionsRouter = Router();

const createBody = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('discount'), gp: z.number().int().positive().max(10_000_000) }),
  z.object({ kind: z.literal('item'), reward_id: z.number().int().positive() }),
]);
const tokenParam = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

/** The owner's QR by full token; anyone else gets 404 (no hint that the token exists). */
async function ownRedemption(token: string, userId: number) {
  const ok = tokenParam.safeParse({ token });
  const r = ok.success ? await byToken(getPool(), token) : null;
  if (!r || Number(r.user_id) !== userId) throw notFound('REDEEM_NOT_FOUND');
  return r;
}

redemptionsRouter.post(
  '/redemptions',
  requirePlayer,
  limiter({ windowMs: 60_000, limit: 5, key: byPlayer }),
  ah(async (req, res) => {
    const body = parse(createBody, req.body);
    const u = await sessionUser(getPool(), req.player?.sub);
    const s = await settings();
    const at = now();
    const { token } = await tx((conn) => createRedemption(conn, Number(u.id), body, s, at), 'READ COMMITTED');
    const r = (await byToken(getPool(), token))!;
    const out: CreateRedemptionResponse = {
      token,
      short_code: shortCodeOf(token),
      expires_at: new Date(r.expires_at).toISOString(),
      kind: r.kind,
      gp: Number(r.gp_used),
      baht: r.kind === 'discount' ? gpToBaht(Number(r.gp_used), rateOf(r)) : null,
      reward: statusView(r, at).reward,
    };
    res.status(201).json(out);
  }),
);

const wallpaperBody = z
  .object({ reward_id: z.number().int().positive(), cost_gp: z.number().int().positive().optional() })
  .strict();

redemptionsRouter.post(
  '/redemptions/wallpaper',
  requirePlayer,
  limiter({ windowMs: 60_000, limit: 10, key: byPlayer }),
  ah(async (req, res) => {
    const body = parse(wallpaperBody, req.body);
    const u = await sessionUser(getPool(), req.player?.sub);
    const s = await settings();
    const { created, view } = await tx((conn) => redeemWallpaper(conn, Number(u.id), body, s, now()));
    const out: WallpaperRedemptionResponse = view;
    res.status(created ? 201 : 200).json(out);
  }),
);

redemptionsRouter.get(
  '/redemptions/:id/file',
  requirePlayer,
  limiter({ windowMs: 60_000, limit: 20, key: byPlayer }),
  ah(async (req, res, next) => {
    const { id } = parse(idParam, req.params);
    const name = await ownedWallpaperFile(getPool(), Number(req.player!.sub), id);
    const type = wallpaperType(name);
    if (!type) throw notFound('WALLPAPER_FILE_MISSING');
    res.set({
      'Content-Type': type === 'png' ? 'image/png' : 'image/jpeg',
      'Content-Disposition': `attachment; filename="botanic-wallpaper-${id}.${type}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-cache',
    });
    res.sendFile(name, { root: wallpaperDir(), cacheControl: false }, (err) => {
      if (!err) return;
      const code = (err as { code?: string }).code;
      if (res.headersSent || code === 'ECONNABORTED') return void res.destroy();
      if (code === 'ENOENT') {
        log.error({ redemption: id }, 'a redeemed wallpaper file is missing on disk');
        res.removeHeader('Content-Disposition');
        res.removeHeader('Content-Type');
        return next(notFound('WALLPAPER_FILE_MISSING'));
      }
      next(err);
    });
  }),
);

redemptionsRouter.get(
  '/redemptions/:token',
  requirePlayer,
  ah(async (req, res) => {
    const r = await ownRedemption(String(req.params.token), Number(req.player!.sub));
    const out: RedemptionStatus = statusView(r, now());
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

redemptionsRouter.post(
  '/redemptions/:token/cancel',
  requirePlayer,
  ah(async (req, res) => {
    const userId = Number(req.player!.sub);
    const r = await ownRedemption(String(req.params.token), userId);
    const at = now();
    await tx((conn) => cancelRedemption(conn, userId, r.token, at));
    void notifyRedemption(r.token);
    res.json(statusView((await byToken(getPool(), r.token))!, at));
  }),
);
