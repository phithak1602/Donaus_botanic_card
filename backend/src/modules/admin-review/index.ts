// AdminReview (/api/admin/review …, docs/08): flagged plays held off the leaderboard (confirm / void) and reported
// nicknames / team-school names (keep / replace with a random name). Contract: shared/src/api-admin-review.ts.
// Roles: admin and staff both review (staff only lose finance + settings). Logic + rules: ./service.ts.
import { Router } from 'express';
import { z } from 'zod';
import type {
  AdminReviewCountsResponse,
  AdminReviewDoneResponse,
  AdminReviewNameResult,
  AdminReviewNamesResponse,
  AdminReviewPlayResult,
  AdminReviewPlaysResponse,
  AdminReviewSuggestion,
  AdminReviewSummary,
} from '@bcq/shared';
import { getPool } from '../../db';
import { ah } from '../../lib/errors';
import { idParam, parse } from '../../lib/http';
import { settings } from '../../settings';
import { staffSession } from '../admin/staff';
import {
  decideName,
  decidePlay,
  listDone,
  listNames,
  listPlays,
  randomSafeName,
  reviewCounts,
  reviewSummary,
} from './service';

export const adminReviewRouter = Router();

const listQuery = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  per_page: z.coerce.number().int().min(1).max(100).default(20),
});

const note = z
  .string()
  .trim()
  .max(255)
  .nullish()
  .transform((v) => (v ? v : null));

const playDecision = z.object({ decision: z.enum(['ok', 'void']), note });
const nameDecision = z.object({
  decision: z.enum(['keep', 'replace']),
  name: z.string().trim().min(1).max(60).optional(),
  note,
});
const suggestQuery = z.object({ kind: z.enum(['user', 'team', 'school']).default('user') });
const nameParams = z.object({ kind: z.enum(['user', 'group']), id: z.coerce.number().int().positive() });

adminReviewRouter.get(
  '/admin/review/counts',
  ...staffSession(),
  ah(async (_req, res) => {
    const out: AdminReviewCountsResponse = await reviewCounts(getPool());
    res.json(out);
  }),
);

adminReviewRouter.get(
  '/admin/review/plays',
  ...staffSession(),
  ah(async (req, res) => {
    const o = parse(listQuery, req.query);
    const db = getPool();
    const s = await settings();
    const { items, total } = await listPlays(db, s, { page: o.page, perPage: o.per_page });
    const out: AdminReviewPlaysResponse = {
      items,
      paging: { page: o.page, per_page: o.per_page, total },
      counts: await reviewCounts(db),
    };
    res.json(out);
  }),
);

adminReviewRouter.post(
  '/admin/review/plays/:id',
  ...staffSession(),
  ah(async (req, res) => {
    const { id } = parse(idParam, req.params);
    const b = parse(playDecision, req.body ?? {});
    const out: AdminReviewPlayResult = await decidePlay(id, b.decision, b.note, req.staff!.sub, await settings());
    res.json(out);
  }),
);

adminReviewRouter.get(
  '/admin/review/names',
  ...staffSession(),
  ah(async (req, res) => {
    const o = parse(listQuery, req.query);
    const db = getPool();
    const s = await settings();
    const { items, total } = await listNames(db, s, { page: o.page, perPage: o.per_page });
    const out: AdminReviewNamesResponse = {
      items,
      paging: { page: o.page, per_page: o.per_page, total },
      counts: await reviewCounts(db),
    };
    res.json(out);
  }),
);

adminReviewRouter.get(
  '/admin/review/names/suggest',
  ...staffSession(),
  ah(async (req, res) => {
    const { kind } = parse(suggestQuery, req.query);
    const s = await settings();
    const out: AdminReviewSuggestion = {
      name: kind === 'user' ? randomSafeName(s, 'user', null) : randomSafeName(s, 'group', kind),
    };
    res.set('Cache-Control', 'no-store');
    res.json(out);
  }),
);

adminReviewRouter.get(
  '/admin/review/summary',
  ...staffSession(),
  ah(async (_req, res) => {
    const out: AdminReviewSummary = await reviewSummary(getPool(), await settings());
    res.json(out);
  }),
);

adminReviewRouter.get(
  '/admin/review/done',
  ...staffSession(),
  ah(async (req, res) => {
    const o = parse(listQuery, req.query);
    const { items, total } = await listDone(getPool(), { page: o.page, perPage: o.per_page });
    const out: AdminReviewDoneResponse = { items, paging: { page: o.page, per_page: o.per_page, total } };
    res.json(out);
  }),
);

adminReviewRouter.post(
  '/admin/review/names/:kind/:id',
  ...staffSession(),
  ah(async (req, res) => {
    const { kind, id } = parse(nameParams, req.params);
    const b = parse(nameDecision, req.body ?? {});
    const out: AdminReviewNameResult = await decideName(
      kind,
      id,
      b.decision,
      b.name ?? null,
      b.note,
      req.staff!.sub,
      await settings(),
    );
    res.json(out);
  }),
);
