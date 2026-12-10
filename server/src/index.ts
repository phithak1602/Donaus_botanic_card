import { createServer } from 'node:http';
import { config } from './config';
import { closePool, dbHealthy } from './db';
import { log } from './lib/log';
import { loadSettings } from './settings';

async function main() {
  let c;
  try {
    c = config();
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }

  if (process.argv.includes('--create-admin')) {
    const { createAdmin } = await import('./scripts/create-admin');
    try {
      await createAdmin();
    } catch (e) {
      console.error('สร้างแอดมินไม่สำเร็จ:', (e as Error).message);
      process.exitCode = 1;
    }
    await closePool();
    return;
  }
  if (process.argv.includes('--rotate-qr')) {
    const { rotateQrNow } = await import('./scripts/rotate-qr');
    await rotateQrNow();
    await closePool();
    return;
  }

  if (!(await dbHealthy())) {
    log.error({ host: c.DB_HOST, db: c.DB_NAME }, 'cannot reach the database: check DB_* in .env and that MySQL is running');
  } else {
    await loadSettings().catch((e) => log.error({ err: e }, 'cannot load settings'));
  }

  const { createApp } = await import('./app');
  const { attachRealtime } = await import('./realtime');
  const { startJobs } = await import('./jobs');
  const app = createApp();
  const server = createServer(app);
  attachRealtime(server);
  startJobs();

  server.listen(c.PORT, c.HOST, () => log.info({ host: c.HOST, port: c.PORT, env: c.NODE_ENV }, 'bcq-api listening'));

  const shutdown = (sig: string) => {
    log.info({ sig }, 'shutting down');
    server.close(() => {
      closePool().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 9000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main();
