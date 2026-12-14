// Public share images and pages (07: GET /share/card/:id.png, /share/run/:id.png "OG image").
//   GET /share/card/:id.png · /share/run/:id.png → 1200×630 image/png (?lang=, default Accept-Language)
//   GET /share/card/:id     · /share/run/:id     → HTML with og:image/og:title for social previews, sends people to the app
// Rendering costs CPU: in-memory LRU of the PNGs + Cache-Control, and a per-IP rate limit.
import { Router, type Request, type Response } from 'express';
import { config } from '../../config';
import { getPool } from '../../db';
import { AppError, ah, notFound } from '../../lib/errors';
import { langOf, limiter } from '../../lib/http';
import { settings } from '../../settings';
import { loadSharp } from './render';
import { cardPage, cardPng, runPage, runPng } from './service';

export const shareRouter = Router();

/** ":id" or ":id.png" → id + whether the image is asked for (one route serves both). */
function target(req: Request): { id: number; png: boolean } {
  const m = /^(\d{1,18})(\.png)?$/.exec(String(req.params.file ?? ''));
  if (!m) throw notFound('NOT_FOUND');
  const id = Number(m[1]);
  if (!Number.isSafeInteger(id) || id <= 0) throw notFound('NOT_FOUND');
  return { id, png: !!m[2] };
}

const appUrl = () => `${config().PUBLIC_BASE_URL.replace(/\/+$/, '')}/`;

async function sendPng(res: Response, render: () => Promise<Buffer>) {
  if (!(await loadSharp())) throw new AppError('SHARE_UNAVAILABLE', 503, 'Share images are not available on this server');
  const png = await render();
  res.set('Cache-Control', 'public, max-age=600');
  // social apps and other sites may embed the image
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  res.type('image/png').send(png);
}

function sendPage(res: Response, html: string) {
  res.set('Cache-Control', 'public, max-age=600');
  res.type('text/html; charset=utf-8').send(html);
}

const shareLimit = limiter({ windowMs: 60_000, limit: 60 });

shareRouter.get(
  '/share/card/:file',
  shareLimit,
  ah(async (req, res) => {
    const { id, png } = target(req);
    const db = getPool();
    const s = await settings();
    const lang = langOf(req);
    if (png) await sendPng(res, () => cardPng(db, id, lang, s));
    else sendPage(res, await cardPage(db, id, lang, s, appUrl()));
  }),
);

shareRouter.get(
  '/share/run/:file',
  shareLimit,
  ah(async (req, res) => {
    const { id, png } = target(req);
    const db = getPool();
    const s = await settings();
    const lang = langOf(req);
    if (png) await sendPng(res, () => runPng(db, id, lang, s));
    else sendPage(res, await runPage(db, id, lang, s, appUrl()));
  }),
);
