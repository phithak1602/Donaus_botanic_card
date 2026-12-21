// Reads and checks .env (zod). A missing or wrong value stops the process with a clear message.
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// .env lives next to dist/ on the server (cwd of pm2), and in backend/ on a dev machine.
const candidates = [
  process.env.BCQ_ENV_FILE,
  resolve(process.cwd(), '.env'),
  resolve(dirname(process.argv[1] ?? '.'), '..', '.env'),
].filter(Boolean) as string[];
const envFile = candidates.find((f) => existsSync(f));
if (envFile && process.env.NODE_ENV !== 'test') dotenv.config({ path: envFile, quiet: true });

const bool = z
  .string()
  .optional()
  .transform((v) => (v ?? '').trim().toLowerCase())
  .refine((v) => ['', 'true', 'false', '1', '0', 'yes', 'no'].includes(v), 'must be true or false')
  .transform((v) => v === 'true' || v === '1' || v === 'yes');
const list = z
  .string()
  .optional()
  .transform((v) =>
    (v ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),
  HOST: z.string().min(1),
  PORT: z.coerce.number().int().positive(),
  PUBLIC_BASE_URL: z.string().url(),
  CORS_ORIGINS: list,
  TRUST_PROXY: z.string().optional().default('0'),
  ADMIN_ALLOWED_IPS: list,
  SERVE_WEB_DIST: bool,
  WEB_DIST_PATH: z.string().optional().default(''),

  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().positive().default(3306),
  DB_NAME: z.string().min(1),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string().optional().default(''),
  DB_POOL_SIZE: z.coerce.number().int().positive().default(10),

  JWT_SECRET: z.string().min(32, 'must be a long random string (32+ characters)'),
  COOKIE_SECURE: bool,
  COOKIE_DOMAIN: z.string().optional().default(''),

  UPLOAD_DIR: z.string().min(1),
  UPLOAD_PUBLIC_URL: z.string().min(1).default('/uploads'),
  UPLOAD_MAX_MB: z.coerce.number().positive().default(5),
  PRIVATE_DIR: z.string().min(1).default('./private-files'),

  PAYMENT_PROVIDER: z.enum(['mock', 'http']).default('mock'),
  PAYMENT_API_URL: z.string().optional().default(''),
  PAYMENT_PUBLIC_KEY: z.string().optional().default(''),
  PAYMENT_SECRET_KEY: z.string().optional().default(''),
  PAYMENT_WEBHOOK_SECRET: z.string().optional().default(''),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const r = schema.safeParse(env);
  if (!r.success) {
    const lines = r.error.issues.map((i) => `  - ${i.path.join('.') || '(env)'}: ${i.message}`);
    const where = envFile ? `(read from ${envFile})` : '(no .env file found — copy .env.example to .env)';
    throw new Error(`Invalid or missing settings in .env ${where}:\n${lines.join('\n')}`);
  }
  const c = r.data;
  const fromUploads = relative(resolve(c.UPLOAD_DIR), resolve(c.PRIVATE_DIR));
  if (!fromUploads.startsWith('..') && !isAbsolute(fromUploads))
    throw new Error('Invalid settings in .env: PRIVATE_DIR must be outside UPLOAD_DIR, which is served to everybody');
  if (c.NODE_ENV === 'production') {
    if (c.PAYMENT_PROVIDER === 'mock')
      console.warn('[config] PAYMENT_PROVIDER=mock in production: orders are marked paid without money');
  }
  return c;
}

export const mockScanAllowed = (c: Pick<Config, 'NODE_ENV'>) => c.NODE_ENV !== 'production';

let current: Config | null = null;
export function config(): Config {
  if (!current) current = loadConfig();
  return current;
}
export function setConfigForTests(c: Config) {
  current = c;
}

/** trust proxy accepts a hop count, true/false, or a list of addresses. */
export function trustProxyValue(v: string): boolean | number | string {
  const t = v.trim().toLowerCase();
  if (t === 'true') return true;
  if (t === 'false' || t === '') return false;
  if (/^\d+$/.test(t)) return Number(t);
  return v;
}
