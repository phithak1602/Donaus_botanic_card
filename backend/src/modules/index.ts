import type { Express } from 'express';
import { routers } from './all';

/** Every module exports a Router; all of them are mounted under /api. */
export function mountModules(app: Express) {
  for (const r of routers) app.use('/api', r);
}
