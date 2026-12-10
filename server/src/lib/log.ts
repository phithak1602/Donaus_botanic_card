import pino from 'pino';

// LOG_LEVEL is read directly so the logger exists before config validation runs.
export const log = pino({
  level: process.env.NODE_ENV === 'test' ? 'silent' : process.env.LOG_LEVEL || 'info',
  base: { app: 'bcq-api' },
  redact: ['req.headers.cookie', 'password', 'code', '*.password', '*.password_hash'],
});
