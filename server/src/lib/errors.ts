import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { log } from './log';

/** Error with a stable code; the web app translates the message itself from `code`. */
export class AppError extends Error {
  constructor(
    public code: string,
    public status = 400,
    message?: string,
    public details?: unknown,
  ) {
    super(message ?? code);
  }
}

export const bad = (code: string, message?: string, details?: unknown) => new AppError(code, 400, message, details);
export const notFound = (code = 'NOT_FOUND', message?: string) => new AppError(code, 404, message);
export const unauthorized = (code = 'UNAUTHORIZED') => new AppError(code, 401);
export const forbidden = (code = 'FORBIDDEN') => new AppError(code, 403);
export const conflict = (code: string, message?: string, details?: unknown) => new AppError(code, 409, message, details);

/** Wrap async route handlers so rejections reach the error middleware. */
export const ah =
  <R extends Request = Request>(fn: (req: R, res: Response, next: NextFunction) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req as R, res, next).catch(next);
  };

export function errorMiddleware(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: { code: 'VALIDATION', message: 'Invalid input', details: err.issues.map((i) => ({ path: i.path, message: i.message })) },
    });
    return;
  }
  const e = err as any;
  if (e?.type === 'entity.too.large' || e?.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Payload too large' } });
    return;
  }
  if (e?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'BAD_JSON', message: 'Invalid JSON' } });
    return;
  }
  log.error({ err, path: req.path }, 'unhandled error');
  res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Something went wrong' } });
}
