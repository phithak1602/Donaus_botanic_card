import type { Request } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import type { Lang } from '@bcq/shared';

/** zod-parse body/query/params, throwing ZodError → 400 VALIDATION. */
export const parse = <T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> => schema.parse(data);

export const idParam = z.object({ id: z.coerce.number().int().positive() });

/** 43-char base64url token (fits CHAR(43) columns). */
export const token43 = () => randomBytes(32).toString('base64url');

export function langOf(req: Request): Lang {
  const q = (req.query.lang as string) || req.cookies?.lang || '';
  if (q === 'th' || q === 'en' || q === 'zh') return q;
  const al = (req.headers['accept-language'] || '').toLowerCase();
  if (al.startsWith('zh')) return 'zh';
  if (al.startsWith('en')) return 'en';
  return 'th';
}

/** In-memory rate limit (single pm2 process). Key = user when signed in, else IP. */
export function limiter(opts: { windowMs: number; limit: number; key?: (req: Request) => string; code?: string }) {
  return rateLimit({
    windowMs: opts.windowMs,
    limit: opts.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => process.env.BCQ_DISABLE_RATE_LIMIT === '1',
    keyGenerator: (req) => opts.key?.(req) ?? ipKeyGenerator(req.ip ?? ''),
    handler: (_req, res) => {
      res.status(429).json({ error: { code: opts.code ?? 'RATE_LIMITED', message: 'Too many requests' } });
    },
  });
}

export const byPlayer = (req: Request) => (req.player ? `p${req.player.sub}` : ipKeyGenerator(req.ip ?? ''));

/** Language of a signed-in player's request: ?lang= or the lang cookie, else the player's saved locale, else Accept-Language. */
export function playerLang(req: Request, locale: string | null | undefined): Lang {
  const explicit = (req.query.lang as string) || req.cookies?.lang;
  if (!explicit && (locale === 'th' || locale === 'en' || locale === 'zh')) return locale;
  return langOf(req);
}
