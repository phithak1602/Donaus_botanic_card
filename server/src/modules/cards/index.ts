// GET /seasons (public) · GET /cards/showcase (public, first page) · GET /me/cards?season= (Collection) · GET /cards/:id (CardDetail) · GET|POST /cards/:id/quiz (BonusQuiz).
import { Router } from 'express';
import { z } from 'zod';
import type { CardDetailResponse, CollectionResponse, QuizAnswerResponse, QuizQuestion, SeasonListItem, ShowcaseResponse } from '@bcq/shared';
import { getPool, q } from '../../db';
import { requirePlayer } from '../../lib/auth';
import { ah } from '../../lib/errors';
import { byPlayer, idParam, langOf, limiter, parse, playerLang } from '../../lib/http';
import { now } from '../../lib/time';
import { settings } from '../../settings';
import { usableRun } from '../runs/service';
import { shareLinks } from '../runs/summary';
import { contentSeason } from '../stations/content';
import { sessionUser } from '../users/service';
import { answerQuiz, cardDetail, collection, quizQuestion, showcase } from './service';

export const cardsRouter = Router();

const collectionQuery = z.object({ season: z.coerce.number().int().positive().optional() });
const quizBody = z.object({ choice: z.number().int().min(0).max(20) });

cardsRouter.get(
  '/seasons',
  ah(async (req, res) => {
    const lang = langOf(req);
    const rows = await q<{ id: number; name_th: string; name_en: string | null; name_zh: string | null; status: 'live' | 'ended'; starts_at: Date; ends_at: Date }>(
      getPool(),
      "SELECT id, name_th, name_en, name_zh, status, starts_at, ends_at FROM seasons WHERE status <> 'draft' ORDER BY starts_at DESC, id DESC",
    );
    const out: SeasonListItem[] = rows.map((r) => ({
      id: Number(r.id),
      name: (lang === 'en' ? r.name_en : lang === 'zh' ? r.name_zh : null) || r.name_th,
      status: r.status,
      starts_at: new Date(r.starts_at).toISOString(),
      ends_at: new Date(r.ends_at).toISOString(),
    }));
    res.json(out);
  }),
);

const showcaseQuery = z.object({ n: z.coerce.number().int().min(1).max(4).default(2) });

cardsRouter.get(
  '/cards/showcase',
  limiter({ windowMs: 60_000, limit: 60 }),
  ah(async (req, res) => {
    const { n } = parse(showcaseQuery, req.query);
    const db = getPool();
    const out: ShowcaseResponse = { cards: await showcase(db, await contentSeason(db, now()), n, langOf(req), await settings()) };
    res.set('Cache-Control', 'no-store').json(out);
  }),
);

cardsRouter.get(
  '/me/cards',
  requirePlayer,
  ah(async (req, res) => {
    const { season } = parse(collectionQuery, req.query);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const at = now();
    // default: the season of the player's usable run, else the season shown on the map
    const run = season == null ? await usableRun(db, Number(u.id), at) : null;
    const seasonId = season ?? (run ? Number(run.season_id) : await contentSeason(db, at));
    const out: CollectionResponse = await collection(db, Number(u.id), seasonId, {
      lang: playerLang(req, u.locale),
      s: await settings(),
      nickname: u.nickname,
    });
    res.json(out);
  }),
);

cardsRouter.get(
  '/cards/:id',
  requirePlayer,
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const out: CardDetailResponse = {
      ...(await cardDetail(db, Number(u.id), id, { lang: playerLang(req, u.locale), s: await settings(), nickname: u.nickname })),
      share: shareLinks('card', id),
    };
    res.json(out);
  }),
);

cardsRouter.get(
  '/cards/:id/quiz',
  requirePlayer,
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const db = getPool();
    const u = await sessionUser(db, req.player?.sub);
    const out: QuizQuestion = await quizQuestion(db, Number(u.id), id, playerLang(req, u.locale), await settings());
    res.json(out);
  }),
);

cardsRouter.post(
  '/cards/:id/quiz',
  requirePlayer,
  limiter({ windowMs: 60_000, limit: 20, key: byPlayer }),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const { choice } = parse(quizBody, req.body);
    const u = await sessionUser(getPool(), req.player?.sub);
    const out: QuizAnswerResponse = await answerQuiz(Number(u.id), id, choice, await settings(), now());
    res.json(out);
  }),
);
