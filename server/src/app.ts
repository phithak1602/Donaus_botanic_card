import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import { existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { config, trustProxyValue } from './config';
import { dbHealthy } from './db';
import { errorMiddleware, notFound } from './lib/errors';
import { adminIpGuard } from './lib/auth';
import { publicSettings, settings } from './settings';
import { VERSION } from './version';
import { mountModules } from './modules';

export function createApp() {
  const c = config();
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxyValue(c.TRUST_PROXY));

  app.use(
    helmet({
      // the SPA sets its own CSP-compatible markup; camera + inline styles from the design need a relaxed policy
      contentSecurityPolicy: c.SERVE_WEB_DIST
        ? {
            useDefaults: true,
            directives: {
              'img-src': ["'self'", 'data:', 'blob:'],
              'media-src': ["'self'", 'blob:'],
              'style-src': ["'self'", "'unsafe-inline'"],
              'script-src': ["'self'"],
              'connect-src': ["'self'", 'ws:', 'wss:'],
              'worker-src': ["'self'", 'blob:'],
            },
          }
        : false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  if (c.CORS_ORIGINS.length) app.use('/api', cors({ origin: c.CORS_ORIGINS, credentials: true }));
  app.use(cookieParser());
  // rawBody is kept for the payment webhook signature (HMAC over the exact bytes received)
  app.use(express.json({ limit: '256kb', verify: (req, _res, buf) => void ((req as any).rawBody = buf) }));

  app.get('/api/health', async (_req, res) => {
    const db = await dbHealthy();
    res.status(db ? 200 : 503).json({ ok: db, db, version: VERSION });
  });

  app.get('/api/settings/public', async (_req, res, next) => {
    try {
      res.set('Cache-Control', 'public, max-age=60');
      res.json(publicSettings(await settings()));
    } catch (e) {
      next(e);
    }
  });

  app.use(['/api/admin', '/admin'], adminIpGuard);
  mountModules(app);

  // staff uploads (card art) live outside dist
  const up = resolve(c.UPLOAD_DIR);
  if (!existsSync(up)) mkdirSync(up, { recursive: true });
  app.use(c.UPLOAD_PUBLIC_URL, express.static(up, { maxAge: '7d', fallthrough: true }));

  app.use('/api', (_req, _res, next) => next(notFound('NOT_FOUND')));

  if (c.SERVE_WEB_DIST && c.WEB_DIST_PATH) {
    const dist = resolve(c.WEB_DIST_PATH);
    const noCache = (p: string) => /[\\/](sw\.js|config\.js|index\.html|registerSW\.js|manifest\.webmanifest)$/.test(p) || /[\\/]locales[\\/]/.test(p);
    app.use(
      express.static(dist, {
        index: false,
        setHeaders: (res, p) => {
          if (noCache(p)) res.setHeader('Cache-Control', 'no-cache');
          else if (/[\\/]assets[\\/]images[\\/]/.test(p)) res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
          else if (/[\\/]assets[\\/]/.test(p)) res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
        },
      }),
    );
    // SPA fallback: every other GET path loads index.html
    app.get(/^(?!\/api\/|\/socket\.io\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(resolve(dist, 'index.html'));
    });
  }

  app.use(errorMiddleware);
  return app;
}
