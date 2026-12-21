// Server tests run against the XAMPP test database `botanic_card_quest_test` (schema + seed imported).
import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
  resolve: { alias: { '@bcq/shared': resolve(__dirname, '../shared/src/index.ts') } },
  test: {
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    env: {
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: '4999',
      PUBLIC_BASE_URL: 'http://localhost:5173',
      CORS_ORIGINS: 'http://localhost:5173',
      TRUST_PROXY: '0',
      DB_HOST: process.env.TEST_DB_HOST ?? '127.0.0.1',
      DB_PORT: process.env.TEST_DB_PORT ?? '3306',
      DB_NAME: process.env.TEST_DB_NAME ?? 'botanic_card_quest_test',
      DB_USER: process.env.TEST_DB_USER ?? 'root',
      DB_PASSWORD: process.env.TEST_DB_PASSWORD ?? '',
      JWT_SECRET: 'test-secret-test-secret-test-secret-test-secret',
      COOKIE_SECURE: 'false',
      UPLOAD_DIR: './uploads-test',
      PRIVATE_DIR: './private-files-test',
      PAYMENT_PROVIDER: 'mock',
      LOG_LEVEL: 'silent',
      BCQ_DISABLE_JOBS: '1',
      BCQ_DISABLE_RATE_LIMIT: '1',
    },
  },
});
